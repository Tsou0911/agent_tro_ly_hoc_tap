import { vi } from "../i18n/vi";

export type Mood =
  | { kind: "practice_done" }
  | { kind: "review"; total_wrong: number; total_graded: number; best_streak: number };

const STREAK_WORTH_SAYING = 3;

/** What Mewmew says about a result code already graded (rule 6): no LLM, no request; equal input gives equal lines. */
export function moodLines(mood: Mood): string[] {
  const t = vi.mewmew.mood;
  if (mood.kind === "practice_done") return [t.practiceDone];
  if (mood.total_graded === 0) return [];
  if (mood.total_wrong === 0) return [t.allRight];
  return [t.someWrong(mood.total_wrong), ...(mood.best_streak >= STREAK_WORTH_SAYING ? [t.streak(mood.best_streak)] : [])];
}
