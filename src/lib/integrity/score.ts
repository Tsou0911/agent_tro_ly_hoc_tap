import type { ReadAloud } from "./speech";
import type { StyleShift } from "./style";

/**
 * M8-05: Integrity Risk Score (PLATFORM_DESIGN §3.3). Pure code (rule 13): signals, points and level come from here;
 * an LLM may only explain them. The weights are starting values to calibrate after the first mock exam.
 */
export type SignalCode =
  | "FOCUS_LOSS" | "FOCUS_TIME" | "FULLSCREEN_EXIT" | "BLOCKED_ACTION" | "HEARTBEAT_GAP" | "IP_CHANGE"
  | "DEVICE_CHANGE" | "PARALLEL_SESSION" | "TEXT_INJECTION" | "STYLE_SHIFT" | "READ_ALOUD";
export type RiskLevel = "low" | "medium" | "high";
export interface Signal { code: SignalCode; points: number; count: number; evidence: Record<string, unknown> }
export interface IntegrityReport { score: number; level: RiskLevel; signals: Signal[]; insufficient: SignalCode[] }
export interface ScoredEvent { seq: number; type: string; client_at: string | null; server_at: string; meta: Record<string, unknown> | null }

const RULES: Record<SignalCode, { each: number; cap: number; hard?: true }> = {
  FOCUS_LOSS: { each: 4, cap: 24 }, FOCUS_TIME: { each: 15, cap: 15 }, FULLSCREEN_EXIT: { each: 8, cap: 16 },
  BLOCKED_ACTION: { each: 3, cap: 15 }, HEARTBEAT_GAP: { each: 10, cap: 30 }, IP_CHANGE: { each: 15, cap: 15 },
  DEVICE_CHANGE: { each: 30, cap: 30, hard: true }, PARALLEL_SESSION: { each: 30, cap: 30, hard: true },
  TEXT_INJECTION: { each: 15, cap: 30 }, STYLE_SHIFT: { each: 20, cap: 20 }, READ_ALOUD: { each: 15, cap: 15 },
};
const BLOCKED = new Set(["copy", "paste", "cut", "contextmenu", "devtools_key", "print_key"]);
export const FOCUS_TIME_MS = 60_000;
/** Heartbeat every 30 s (exam-lockdown.tsx); allow 2.5 intervals because browsers slow timers in busy tabs. */
export const HEARTBEAT_GAP_MS = 75_000;
const EVIDENCE_ITEMS = 5;

const time = (e: ScoredEvent) => Date.parse(e.client_at ?? e.server_at);

export function levelOf(score: number, hard: boolean): RiskLevel {
  const level: RiskLevel = score >= 50 ? "high" : score >= 25 ? "medium" : "low";
  return hard && level === "low" ? "medium" : level;
}

export function integrityReport(input: {
  events: ScoredEvent[];
  /** Server times of the exam. With them, silence before the first or after the last heartbeat counts too. */
  window?: { start: string; end: string; resumedAt?: readonly string[] };
  style?: StyleShift | null;
  readAloud?: ReadAloud[];
}): IntegrityReport {
  const events = [...input.events].sort((a, b) => a.seq - b.seq || time(a) - time(b));
  const found = new Map<SignalCode, { count: number; evidence: Record<string, unknown> }>();
  const add = (code: SignalCode, count: number, evidence: Record<string, unknown>) => { if (count > 0) found.set(code, { count, evidence }); };
  const at = (list: ScoredEvent[]) => list.slice(0, EVIDENCE_ITEMS).map((e) => e.client_at ?? e.server_at);
  const ofType = (...types: string[]) => events.filter((e) => types.includes(e.type));

  const away = ofType("blur", "visibility_hidden");
  const awayMs = away.reduce((sum, e) => sum + (Number(e.meta?.away_ms) || 0), 0);
  add("FOCUS_LOSS", away.length, { at: at(away) });
  add("FOCUS_TIME", awayMs > FOCUS_TIME_MS ? 1 : 0, { away_seconds: Math.round(awayMs / 1000) });
  const fullscreen = ofType("fullscreen_exit");
  add("FULLSCREEN_EXIT", fullscreen.length, { at: at(fullscreen) });
  const blocked = events.filter((e) => BLOCKED.has(e.type));
  add("BLOCKED_ACTION", blocked.length, { types: [...new Set(blocked.map((e) => e.type))], at: at(blocked) });
  const injected = ofType("text_injection");
  add("TEXT_INJECTION", injected.length, { chars: injected.slice(0, EVIDENCE_ITEMS).map((e) => Number(e.meta?.added) || null), at: at(injected) });
  add("IP_CHANGE", ofType("ip_change").length ? 1 : 0, { at: at(ofType("ip_change")) });
  add("DEVICE_CHANGE", ofType("device_change").length ? 1 : 0, { at: at(ofType("device_change")) });
  add("PARALLEL_SESSION", ofType("parallel_session").length ? 1 : 0, { at: at(ofType("parallel_session")) });

  // Gaps: heartbeats too far apart, or client seq numbers missing (events the server never received).
  const beats = ofType("heartbeat").sort((a, b) => time(a) - time(b));
  const received = beats.map((b) => Date.parse(b.server_at));
  const resumed = (input.window?.resumedAt ?? []).map((t) => Date.parse(t));
  const silences: number[] = [];
  // The teacher's lock itself (locked → resumed) is not the student's silence; what follows the last resume is.
  const quiet = (ms: number, from: number, to: number) => {
    const own = ms - (Math.max(from, ...resumed.filter((t) => t <= to)) - from);
    if (own > HEARTBEAT_GAP_MS) silences.push(own);
  };
  beats.slice(1).forEach((b, i) => quiet(time(b) - time(beats[i]), received[i], received[i + 1]));
  if (input.window) {
    const [start, end] = [Date.parse(input.window.start), Date.parse(input.window.end)];
    const first = beats.length ? Math.min(...received) : end;
    quiet(first - start, start, first);
    // An exam locked until after its deadline is resumed later than `end`: that silence is the teacher's lock too.
    if (beats.length) quiet(end - Math.max(...received), Math.max(...received), Infinity);
  }
  const silentMs = silences.reduce((a, b) => a + b, 0);
  // Telemetry blocked for most of the exam must not look like one short drop: it takes the full cap.
  const mostlySilent = input.window && silentMs > (Date.parse(input.window.end) - Date.parse(input.window.start)) / 2;
  const seqs = events.filter((e) => e.seq > 0).map((e) => e.seq);
  const missing = seqs.length ? Math.max(...seqs) - new Set(seqs).size : 0;
  add("HEARTBEAT_GAP", Math.max(silences.length + (missing > 0 ? 1 : 0), mostlySilent ? 3 : 0), {
    long_gaps: silences.length, silent_seconds: Math.round(silentMs / 1000), missing_seq: missing,
  });

  const insufficient: SignalCode[] = [];
  if (input.style?.status === "ok") add("STYLE_SHIFT", input.style.flagged ? 1 : 0, { distance: input.style.distance, samples: input.style.samples, features: input.style.evidence });
  else if (input.style) insufficient.push("STYLE_SHIFT");
  const spoken = input.readAloud ?? [];
  const flagged = spoken.filter((r) => r.status === "ok" && r.flagged);
  if (spoken.some((r) => r.status === "ok")) add("READ_ALOUD", flagged.length ? 1 : 0, { answers: flagged });
  else if (spoken.length) insufficient.push("READ_ALOUD");

  const signals: Signal[] = [...found].map(([code, f]) => ({ code, count: f.count, points: Math.min(RULES[code].cap, RULES[code].each * f.count), evidence: f.evidence }));
  signals.sort((a, b) => b.points - a.points);
  const score = signals.reduce((sum, s) => sum + s.points, 0);
  return { score, level: levelOf(score, signals.some((s) => RULES[s.code].hard)), signals, insufficient };
}
