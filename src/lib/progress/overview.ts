export interface OverviewMember { group_id: string; student_id: string; joined_at: string }
export interface OverviewTest { id: string; group_id: string; title: string; due_date: string | null }
export interface OverviewAttempt { test_id: string; student_id: string }

/** Students who joined before a published test's due date and never submitted it. */
export function lateSubmissions<T extends OverviewTest>(tests: T[], members: OverviewMember[], attempts: OverviewAttempt[]) {
  const done = new Set(attempts.map((a) => `${a.test_id}/${a.student_id}`));
  return tests.flatMap((test) =>
    test.due_date === null
      ? []
      : members
          .filter(
            (m) =>
              m.group_id === test.group_id &&
              Date.parse(m.joined_at) <= Date.parse(test.due_date!) &&
              !done.has(`${test.id}/${m.student_id}`),
          )
          .map((m) => ({ studentId: m.student_id, test })),
  );
}

export function countBy<T>(rows: T[], key: (row: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
  return counts;
}
