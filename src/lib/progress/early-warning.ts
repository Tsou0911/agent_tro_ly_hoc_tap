/** M8-13 (C-33/C-34): deterministic early-warning flags (rule 6). Rules from PLATFORM_DESIGN §2.6. */
export const INACTIVE_DAYS = 3;
export const LATE_TESTS = 2;
const DAY_MS = 86_400_000;

export type WarningReason = "aim" | "inactive" | "late_tests";
export interface EarlyWarning { studentId: string; reasons: WarningReason[]; lateTests: number }

/**
 * A student is flagged when an aim is `at_risk`/`late` (aim % trails elapsed time by > 25 points, from aims.ts),
 * when they logged no activity for 3 days (only once they have been in the class that long),
 * or when 2+ tests are past due without a submission.
 */
export function earlyWarnings(input: {
  students: { id: string; joined_at: string }[];
  now: number;
  activeIds: ReadonlySet<string>;
  lateCounts: ReadonlyMap<string, number>;
  aimFlagged: ReadonlySet<string>;
}): EarlyWarning[] {
  return input.students
    .map((s) => {
      const lateTests = input.lateCounts.get(s.id) ?? 0;
      const reasons: WarningReason[] = [];
      if (input.aimFlagged.has(s.id)) reasons.push("aim");
      if (!input.activeIds.has(s.id) && input.now - Date.parse(s.joined_at) >= INACTIVE_DAYS * DAY_MS) reasons.push("inactive");
      if (lateTests >= LATE_TESTS) reasons.push("late_tests");
      return { studentId: s.id, reasons, lateTests };
    })
    .filter((w) => w.reasons.length > 0)
    .sort((a, b) => b.reasons.length - a.reasons.length || b.lateTests - a.lateTests);
}
