import { describe, expect, it } from "vitest";
import { vi } from "../i18n/vi";
import { moodLines } from "./mood";

const t = vi.mewmew.mood;
const review = (total_wrong: number, total_graded: number, best_streak: number) => moodLines({ kind: "review", total_wrong, total_graded, best_streak });

describe("moodLines (M9-02a)", () => {
  it("praises a finished practice and a test with nothing wrong", () => {
    expect(moodLines({ kind: "practice_done" })).toEqual([t.practiceDone]);
    expect(review(0, 5, 5)).toEqual([t.allRight]);
  });
  it("comforts after mistakes and adds the streak from three right answers in a row", () => {
    expect(review(2, 5, 2)).toEqual([t.someWrong(2)]);
    expect(review(2, 8, 3)).toEqual([t.someWrong(2), t.streak(3)]);
  });
  it("says nothing when no question could be graded by code", () => {
    expect(review(0, 0, 0)).toEqual([]);
  });
});
