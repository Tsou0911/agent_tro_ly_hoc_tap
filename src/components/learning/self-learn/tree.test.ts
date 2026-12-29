import { describe, expect, it } from "vitest";
import { decksOf, groupsOf, matches } from "./tree";
import type { PracticeItem } from "./types";

const item = (over: Partial<PracticeItem>) =>
  ({ display_level: "A1", collection: "", topic: "Từ vựng", title_vi: "", title_target: "", summary_vi: "", search_keywords: "", ...over }) as PracticeItem;

describe("practice tree (S2-15)", () => {
  it("groups grammar by level and vocabulary by collection, for any language", () => {
    const items = [item({}), item({ display_level: "A2" }), item({ collection: "JLPT", display_level: "N5" }), item({ collection: "JLPT", display_level: "N4" })];
    expect(groupsOf("grammar", items)).toEqual(["A1", "A2", "N5", "N4"]);
    expect(groupsOf("vocab", items)).toEqual(["", "JLPT"]);
    expect(decksOf("vocab", items, "JLPT").map((d) => d.level)).toEqual(["N5", "N4"]);
  });

  it("finds text typed without marks", () => {
    expect(matches(item({ title_vi: "Thì hiện tại đơn" }), "hien tai don")).toBe(true);
    expect(matches(item({ title_vi: "吗 (ma)" }), "吗")).toBe(true);
    expect(matches(item({ title_vi: "Thì hiện tại đơn" }), "qua khu")).toBe(false);
  });
});
