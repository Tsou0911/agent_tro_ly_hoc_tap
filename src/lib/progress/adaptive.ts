import { BASELINE_MASTERY, masteryLevelLabel, type MasteryLevel, type SkillMasteryInput } from "./mastery";

/** Skills the practice page can train; reading and grammar_vocab have no practice mode yet. */
export const PRACTICE_MODES = ["listening", "speaking", "writing"] as const;
export type AdaptiveMode = (typeof PRACTICE_MODES)[number];
export type PracticeReason = "start" | "weakest" | "least_practiced";
export interface PracticePick { mode: AdaptiveMode; level: MasteryLevel; topic: string | null; reason_code: PracticeReason }
export interface PracticeSessionInput { mode: string; created_at: string }
export interface ActiveAimInput { title: string; target_listening: number; target_writing: number; target_speaking_mins: number }

const AIM_TARGET = { listening: "target_listening", speaking: "target_speaking_mins", writing: "target_writing" } as const;

/**
 * Rule 6: deterministic next practice. Lowest mastery % first (unrecorded = baseline);
 * ties go to the skill practiced least recently (never first), then listening → speaking → writing.
 * Level is the mastery band of that skill; topic is the title of an active aim that targets it.
 */
export function pickPractice(
  mastery: readonly SkillMasteryInput[],
  sessions: readonly PracticeSessionInput[],
  activeAims: readonly ActiveAimInput[] = [],
): PracticePick {
  const ranked = PRACTICE_MODES.map((mode) => {
    const row = mastery.find((r) => r.skill === mode);
    const prob = Number(row?.mastery_prob);
    const times = sessions.filter((s) => s.mode === mode).map((s) => Date.parse(s.created_at)).filter(Number.isFinite);
    return { mode, recorded: row !== undefined, last: Math.max(-1, ...times), ...masteryLevelLabel(Number.isFinite(prob) ? prob : BASELINE_MASTERY) };
  }).sort((a, b) => a.pct - b.pct || a.last - b.last);
  const [pick, next] = ranked;
  const reason_code: PracticeReason = !ranked.some((r) => r.recorded || r.last >= 0) ? "start"
    : pick.pct < next.pct ? "weakest" : "least_practiced";
  const aim = activeAims.find((a) => a[AIM_TARGET[pick.mode]] > 0);
  return { mode: pick.mode, level: pick.level, topic: aim?.title.trim().slice(0, 120) || null, reason_code };
}
