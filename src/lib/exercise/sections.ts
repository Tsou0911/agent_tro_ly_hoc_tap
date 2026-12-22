export interface ExamSection<T> {
  passage: string | null;
  questions: T[];
}

/** S2-07: the parts of one exam: questions without a passage first, then one part per passage. */
export function examSections<T extends { passage: string | null }>(questions: readonly T[]): ExamSection<T>[] {
  const parts = new Map<string, T[]>([["", []]]);
  for (const question of questions) {
    const passage = question.passage?.trim() ?? "";
    parts.set(passage, [...(parts.get(passage) ?? []), question]);
  }
  return [...parts].filter(([, list]) => list.length > 0).map(([passage, list]) => ({ passage: passage || null, questions: list }));
}
