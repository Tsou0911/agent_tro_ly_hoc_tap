import { describe, expect, it } from "vitest";
import { integrityReport, levelOf, type ScoredEvent } from "./score";

const T0 = Date.parse("2026-12-18T02:00:00Z");
let seq = 0;
const ev = (type: string, offsetS: number, meta: Record<string, unknown> = {}): ScoredEvent =>
  ({ seq: ++seq, type, client_at: new Date(T0 + offsetS * 1000).toISOString(), server_at: new Date(T0 + offsetS * 1000).toISOString(), meta });
const beats = (until: number, every = 30) => Array.from({ length: Math.floor(until / every) + 1 }, (_, i) => ev("heartbeat", i * every));

describe("integrity score (M8-05)", () => {
  it("is low and empty for a clean session", () => {
    seq = 0;
    expect(integrityReport({ events: beats(600) })).toEqual({ score: 0, level: "low", signals: [], insufficient: [] });
  });

  it("adds capped points per signal and keeps evidence", () => {
    seq = 0;
    const events = [
      ...beats(600),
      ...Array.from({ length: 8 }, (_, i) => ev("visibility_hidden", 40 + i * 10, { away_ms: "9000" })), // 8 × 4 = 32 → cap 24; 72 s away
      ev("fullscreen_exit", 100), ev("paste", 110), ev("copy", 120),
      ev("text_injection", 130, { added: "120" }),
    ];
    const r = integrityReport({ events });
    const points = Object.fromEntries(r.signals.map((s) => [s.code, s.points]));
    expect(points).toEqual({ FOCUS_LOSS: 24, FOCUS_TIME: 15, FULLSCREEN_EXIT: 8, BLOCKED_ACTION: 6, TEXT_INJECTION: 15 });
    expect(r.score).toBe(68);
    expect(r.level).toBe("high");
    expect(r.signals.find((s) => s.code === "TEXT_INJECTION")?.evidence).toMatchObject({ chars: [120] });
  });

  it("counts heartbeat gaps and missing seq, and a hard signal makes the level at least medium", () => {
    seq = 0;
    const events = [ev("heartbeat", 0), ev("heartbeat", 30), ev("heartbeat", 200)];
    events.push({ ...ev("heartbeat", 230), seq: 9 }); // seq 4..8 never arrived
    events.push({ seq: 0, type: "parallel_session", client_at: null, server_at: new Date(T0).toISOString(), meta: {} });
    const r = integrityReport({ events });
    expect(r.signals.find((s) => s.code === "HEARTBEAT_GAP")).toMatchObject({ points: 20, evidence: { long_gaps: 1, missing_seq: 5 } });
    expect(r.signals.find((s) => s.code === "PARALLEL_SESSION")?.points).toBe(30);
    expect(r.level).toBe("high");
    expect(levelOf(10, true)).toBe("medium");
    expect(levelOf(10, false)).toBe("low");
  });

  it("counts silence at both ends of the exam, so blocked telemetry never looks clean", () => {
    const at = (s: number) => new Date(T0 + s * 1000).toISOString();
    const window = { start: at(0), end: at(1800) };
    const gap = (events: ScoredEvent[], w: Parameters<typeof integrityReport>[0]["window"] = window) =>
      integrityReport({ events, window: w }).signals.find((s) => s.code === "HEARTBEAT_GAP");
    seq = 0;
    expect(gap(beats(1800))).toBeUndefined();
    expect(gap([])).toMatchObject({ points: 30, evidence: { long_gaps: 1, silent_seconds: 1800 } }); // nothing ever arrived
    expect(integrityReport({ events: [], window }).level).toBe("medium");
    seq = 0;
    expect(gap(beats(60))).toMatchObject({ points: 30, evidence: { silent_seconds: 1740 } }); // blocked after one minute
    seq = 0;
    expect(gap(beats(1500))).toMatchObject({ points: 10 }); // closed the page five minutes early
    // Locked at 10:00, resumed by the teacher at 20:00: that silence is not the student's.
    seq = 0;
    const resumed = [...beats(600), ...Array.from({ length: 20 }, (_, i) => ev("heartbeat", 1230 + i * 30))];
    expect(gap(resumed, { ...window, resumedAt: [at(1200)] })).toBeUndefined();
    const lockedToTheEnd = resumed.slice(0, 1);
    expect(gap(lockedToTheEnd, window)).toBeDefined();
    expect(gap(lockedToTheEnd, { ...window, resumedAt: [at(99_999)] })).toBeUndefined(); // unlocked only after the deadline
    expect(gap(resumed, { ...window, resumedAt: [at(1200), at(2399)] })).toBeUndefined(); // a later lock does not bring the first one back
    expect(gap(resumed)).toMatchObject({ points: 10 });
    // Resumed at 20:00, then nothing until the end: the ten minutes after the lock are the student's.
    expect(gap(lockedToTheEnd, { ...window, resumedAt: [at(1200)] })).toMatchObject({ evidence: { long_gaps: 1, silent_seconds: 600 } });
  });

  it("scores STYLE_SHIFT / READ_ALOUD only with enough baseline, else lists them as insufficient", () => {
    seq = 0;
    const r = integrityReport({
      events: beats(60),
      style: { status: "insufficient", samples: 1 },
      readAloud: [{ status: "ok", samples: 2, flagged: true, wpm: 190, baseline_wpm: 110, pause_cv: 0.1 }],
    });
    expect(r.insufficient).toEqual(["STYLE_SHIFT"]);
    expect(r.signals).toEqual([expect.objectContaining({ code: "READ_ALOUD", points: 15 })]);
  });
});
