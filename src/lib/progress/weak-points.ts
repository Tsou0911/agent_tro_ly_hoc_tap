import type { QuestionType } from "../../types/database";

export type WeakPoint = { question_type: QuestionType; wrong: number; total: number; tests: number };

/** M9-02c: repeated = wrong in 2+ tests, 3+ questions and 40%+ of that type. Worst first, at most 3. Ungraded answers do not count. */
export function weakPoints(rows: { attempt_id: string; question_type: QuestionType; is_correct: boolean | null }[]): WeakPoint[] {
  const byType = new Map<QuestionType, { wrong: number; total: number; tests: Set<string> }>();
  for (const { attempt_id, question_type, is_correct } of rows) {
    if (is_correct === null) continue;
    const type = byType.get(question_type) ?? { wrong: 0, total: 0, tests: new Set() };
    byType.set(question_type, type);
    type.total += 1;
    if (!is_correct) { type.wrong += 1; type.tests.add(attempt_id); }
  }
  return [...byType].map(([question_type, { wrong, total, tests }]) => ({ question_type, wrong, total, tests: tests.size }))
    .filter(({ wrong, total, tests }) => tests >= 2 && wrong >= 3 && wrong * 5 >= total * 2)
    .sort((a, b) => b.wrong / b.total - a.wrong / a.total || b.wrong - a.wrong || (a.question_type < b.question_type ? -1 : 1))
    .slice(0, 3);
}
