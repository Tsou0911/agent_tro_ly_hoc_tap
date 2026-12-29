/** S2-15: how well a word or grammar lesson is remembered. Deterministic (Leitner boxes): no AI, no guess. */
export const INTERVAL_DAYS = [0, 1, 3, 7, 16, 35];
const PASS_RATIO = 0.8;
const DAY_MS = 86_400_000;

export interface Memory { box: number; reviewed_at: string }
export type MemoryStage = "new" | "weak" | "learning" | "strong";
export interface GradedAnswer { attempt_id: string; score_ratio: number; created_at: string }

export const dueAt = (memory: Memory) => new Date(Date.parse(memory.reviewed_at) + INTERVAL_DAYS[memory.box] * DAY_MS).toISOString();
export const isDue = (memory: Memory | null, now: number) => memory !== null && Date.parse(dueAt(memory)) <= now;
export const stageOf = (memory: Memory | null): MemoryStage =>
  memory === null ? "new" : memory.box === 0 ? "weak" : memory.box < 4 ? "learning" : "strong";

/** One recall. Right moves one box up, but only when it is due: repeating within the hour is no proof of memory. */
export function recall(memory: Memory | null, remembered: boolean, at: string): Memory {
  if (!remembered) return { box: 0, reviewed_at: at };
  if (memory && !isDue(memory, Date.parse(at))) return memory;
  return { box: Math.min((memory?.box ?? 0) + 1, INTERVAL_DAYS.length - 1), reviewed_at: at };
}

/** The saved state followed by the exercises answered after it. All answers of one attempt count as one recall. */
export function replay(saved: Memory | null, answers: readonly GradedAnswer[]): Memory | null {
  const attempts = new Map<string, { at: string; ratios: number[] }>();
  for (const { attempt_id, score_ratio, created_at } of answers) {
    if (saved && Date.parse(created_at) <= Date.parse(saved.reviewed_at)) continue;
    const attempt = attempts.get(attempt_id) ?? { at: created_at, ratios: [] };
    attempt.ratios.push(Number(score_ratio));
    attempts.set(attempt_id, attempt);
  }
  return [...attempts.values()]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .reduce<Memory | null>((memory, { at, ratios }) => recall(memory, ratios.reduce((sum, r) => sum + r, 0) / ratios.length >= PASS_RATIO, at), saved);
}
