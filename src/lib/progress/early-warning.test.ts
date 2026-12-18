import { describe, expect, it } from "vitest";
import { earlyWarnings } from "./early-warning";

const NOW = Date.parse("2026-12-17T12:00:00Z");
const OLD = "2026-12-01T00:00:00Z";

describe("earlyWarnings (M8-13)", () => {
  it("flags lagging aims, 3 days without activity and 2+ late tests, most reasons first", () => {
    const result = earlyWarnings({
      students: [
        { id: "ok", joined_at: OLD },
        { id: "aim", joined_at: OLD },
        { id: "all", joined_at: OLD },
        { id: "one-late", joined_at: OLD },
        { id: "new", joined_at: "2026-12-16T00:00:00Z" },
      ],
      now: NOW,
      activeIds: new Set(["ok", "aim", "one-late"]),
      lateCounts: new Map([["all", 3], ["one-late", 1]]),
      aimFlagged: new Set(["aim", "all"]),
    });
    expect(result).toEqual([
      { studentId: "all", reasons: ["aim", "inactive", "late_tests"], lateTests: 3 },
      { studentId: "aim", reasons: ["aim"], lateTests: 0 },
    ]);
  });
});
