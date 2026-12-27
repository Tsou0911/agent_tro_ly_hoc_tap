import { describe, expect, it } from "vitest";
import { drawExam, drawSize } from "./draw";

const question = (n: number, passage: string | null = null) => ({ id: `q${n}`, passage, options: ["a", "b", "c", "d"] });
const pool = (size: number) => Array.from({ length: size }, (_, n) => question(n));
const ids = (list: { id: string }[]) => list.map((q) => q.id);

describe("drawSize (S2-13)", () => {
  it("is short only when every question is an open task", () => {
    const open = { question_type: "open_response" };
    expect(drawSize("writing", [open, open])).toBe(2);
    expect(drawSize("speaking", [open, open])).toBe(5);
    expect(drawSize("writing", [open, { question_type: "sentence_ordering" }])).toBe(20);
    expect(drawSize("writing", [])).toBe(20);
  });
});

describe("drawExam (S2-06)", () => {
  it("AC1: the same seed gives the same exam, another seed another order", () => {
    const all = pool(20);
    expect(drawExam("s1", all, new Map())).toEqual(drawExam("s1", all, new Map()));
    expect(ids(drawExam("s1", all, new Map()))).not.toEqual(ids(drawExam("s2", all, new Map())));
    expect(all[0].options).toEqual(["a", "b", "c", "d"]);
    expect(drawExam("s1", all, new Map()).some((q) => q.options.join("") !== "abcd")).toBe(true);
  });

  it("AC2: two exams in a row share no question, the third reuses the one seen longest ago", () => {
    const all = pool(40);
    const first = drawExam("s1", all, new Map());
    const seen = new Map(first.map((q) => [q.id, "2026-12-20T00:00:00Z"]));
    const second = drawExam("s2", all, seen);
    expect(second).toHaveLength(20);
    expect(ids(second).filter((id) => seen.has(id))).toEqual([]);
    for (const q of second) seen.set(q.id, "2026-12-21T00:00:00Z");
    expect(ids(drawExam("s3", all, seen)).sort()).toEqual(ids(first).sort());
  });

  it("AC3: keeps a passage whole and in order, even past the size", () => {
    const all = [question(1, "P"), question(2), question(3, "P "), question(4, ""), question(5, "P")];
    for (const seed of ["a", "b", "c", "d", "e", "f"]) {
      const drawn = ids(drawExam(seed, all, new Map(), 2)).join(",");
      if (drawn.includes("q1") || drawn.includes("q3") || drawn.includes("q5")) expect(drawn).toContain("q1,q3,q5");
    }
    // One unseen question is enough to bring its whole passage forward.
    const seen = new Map(["q1", "q2", "q3", "q4"].map((id) => [id, "2026-12-20T00:00:00Z"]));
    expect(ids(drawExam("a", all, seen, 1))).toEqual(["q1", "q3", "q5"]);
  });

  it("AC4: a pool smaller than the size returns every question once", () => {
    expect(ids(drawExam("s", pool(4), new Map())).sort()).toEqual(["q0", "q1", "q2", "q3"]);
    expect(drawExam("s", [], new Map())).toEqual([]);
  });

  it("S2-12: keeps letter-only options (TOEIC Part 2) in A, B, C order", () => {
    const part2 = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, passage: null, options: ["(A)", "(B)", "(C)"] }));
    for (const seed of ["a", "b", "c"]) {
      for (const q of drawExam(seed, part2, new Map())) expect(q.options).toEqual(["(A)", "(B)", "(C)"]);
    }
  });
});
