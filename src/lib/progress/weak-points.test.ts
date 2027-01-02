import { describe, expect, it } from "vitest";
import type { QuestionType } from "../../types/database";
import { weakPoints } from "./weak-points";

/** One test: "x" wrong, "o" right, "-" not graded by code. */
const test = (attempt_id: string, question_type: QuestionType, marks: string) =>
  [...marks].map((mark) => ({ attempt_id, question_type, is_correct: mark === "-" ? null : mark === "o" }));

describe("weakPoints (M9-02c)", () => {
  it("needs 2 tests, 3 wrong and 40% of the type", () => {
    expect(weakPoints([])).toEqual([]);
    expect(weakPoints([...test("a", "mcq", "xxxxxx"), ...test("b", "mcq", "ooo")])).toEqual([]); // AC4: one test only
    expect(weakPoints([...test("a", "mcq", "x"), ...test("b", "mcq", "x")])).toEqual([]);
    expect(weakPoints([...test("a", "mcq", "xxooo"), ...test("b", "mcq", "xxooo")])).toEqual([{ question_type: "mcq", wrong: 4, total: 10, tests: 2 }]);
    expect(weakPoints([...test("a", "mcq", "xxooo"), ...test("b", "mcq", "xxoooo")])).toEqual([]);
  });

  it("skips ungraded answers", () => {
    expect(weakPoints([...test("a", "essay", "---"), ...test("b", "essay", "---")])).toEqual([]);
    expect(weakPoints([...test("a", "mcq", "xx-----"), ...test("b", "mcq", "x---")])).toMatchObject([{ wrong: 3, total: 3 }]);
  });

  it("puts the worst first, at most 3, whatever the row order", () => {
    const rows = (["reading", "listening", "gap_fill", "mcq"] as const).flatMap((type, i) => [...test("a", type, "xx"), ...test("b", type, "xx" + "o".repeat(i))]);
    const types = weakPoints(rows).map((point) => point.question_type);
    expect(types).toEqual(["reading", "listening", "gap_fill"]);
    expect(weakPoints([...rows].reverse()).map((point) => point.question_type)).toEqual(types);
  });
});
