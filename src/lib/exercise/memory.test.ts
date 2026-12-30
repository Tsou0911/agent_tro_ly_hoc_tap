import { describe, expect, it } from "vitest";
import { dueAt, isDue, recall, replay, stageOf } from "./memory";

const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString();
const answer = (attempt_id: string, score_ratio: number, n: number) => ({ attempt_id, score_ratio, created_at: day(n) });

describe("memory (S2-15)", () => {
  it("moves up only when the review is due, up to the last box", () => {
    let memory = recall(null, true, day(0));
    expect(memory).toEqual({ box: 1, reviewed_at: day(0) });
    expect(dueAt(memory)).toBe("2026-01-01T17:00:00.000Z"); // midnight in Vietnam
    expect(recall(memory, true, day(0.5))).toBe(memory);
    for (const n of [1, 4, 11, 27, 62, 97]) memory = recall(memory, true, day(n));
    expect(memory).toEqual({ box: 5, reviewed_at: day(97) });
    expect(stageOf(memory)).toBe("strong");
  });

  it("counts days in Vietnam, not 24 hours", () => {
    const learned = recall(null, true, "2026-12-01T20:00:00+07:00");
    expect(recall(learned, true, "2026-12-01T23:59:00+07:00").box).toBe(1);
    expect(recall(learned, true, "2026-12-02T19:50:00+07:00").box).toBe(2);
    expect(dueAt({ box: 1, reviewed_at: "2026-12-02T00:30:00+07:00" })).toBe("2026-12-02T17:00:00.000Z");
  });

  it("sends a forgotten item back to the start, due at once", () => {
    const memory = recall({ box: 4, reviewed_at: day(0) }, false, day(2));
    expect(memory).toEqual({ box: 0, reviewed_at: day(2) });
    expect(isDue(memory, Date.parse(day(2)))).toBe(true);
    expect([stageOf(null), stageOf(memory), isDue(null, Date.now())]).toEqual(["new", "weak", false]);
  });

  it("counts one attempt as one recall and needs 80% right", () => {
    expect(replay(null, [])).toBeNull();
    expect(replay(null, [1, 1, 1, 1, 0].map((r) => answer("a", r, 0)))?.box).toBe(1);
    expect(replay(null, [1, 1, 0].map((r) => answer("a", r, 0)))?.box).toBe(0);
    expect(replay(null, [answer("b", 1, 1), answer("a", 1, 0)])?.box).toBe(2); // any order
  });

  it("adds to the saved card only what was answered after it", () => {
    const saved = { box: 3, reviewed_at: day(5) };
    expect(replay(saved, [answer("a", 0, 4)])).toEqual(saved);
    expect(replay(saved, [answer("a", 0, 6)])).toEqual({ box: 0, reviewed_at: day(6) });
  });
});
