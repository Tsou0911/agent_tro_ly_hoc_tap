import { describe, expect, it } from "vitest";
import { fuseRanks, vectorLiteral } from "./hybrid";

describe("fuseRanks", () => {
  it("puts ids found by both lists first and keeps vector-only ids", () => {
    expect(fuseRanks([["a", "b", "c"], ["c", "x"]])).toEqual(["c", "a", "b", "x"]);
  });

  it("is the lexical order when there is no vector list, ties keep first appearance", () => {
    expect(fuseRanks([["a", "b"]])).toEqual(["a", "b"]);
    expect(fuseRanks([["a"], ["b"]])).toEqual(["a", "b"]);
    expect(fuseRanks([[], []])).toEqual([]);
  });

  it("writes a pgvector literal", () => {
    expect(vectorLiteral([0.5, -1, 0])).toBe("[0.5,-1,0]");
  });
});
