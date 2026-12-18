import { describe, expect, it } from "vitest";
import { countBy, lateSubmissions } from "./overview";

const test = { id: "t1", group_id: "g1", title: "Quiz", due_date: "2026-12-10T10:00:00Z" };

describe("lateSubmissions", () => {
  it("flags members who joined before the due date and did not submit", () => {
    const members = [
      { group_id: "g1", student_id: "a", joined_at: "2026-12-01T00:00:00Z" },
      { group_id: "g1", student_id: "b", joined_at: "2026-12-01T00:00:00Z" },
      { group_id: "g1", student_id: "late-joiner", joined_at: "2026-12-11T00:00:00Z" },
      { group_id: "g2", student_id: "other-class", joined_at: "2026-12-01T00:00:00Z" },
    ];
    const result = lateSubmissions([test], members, [{ test_id: "t1", student_id: "a" }]);
    expect(result.map((r) => r.studentId)).toEqual(["b"]);
  });

  it("ignores tests without a due date", () => {
    const members = [{ group_id: "g1", student_id: "a", joined_at: "2026-12-01T00:00:00Z" }];
    expect(lateSubmissions([{ ...test, due_date: null }], members, [])).toEqual([]);
  });
});

describe("countBy", () => {
  it("counts rows per key", () => {
    expect(countBy(["g1", "g2", "g1"], (g) => g)).toEqual(new Map([["g1", 2], ["g2", 1]]));
  });
});
