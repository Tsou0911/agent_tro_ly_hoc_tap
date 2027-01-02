import { expect, it } from "vitest";
import { examSections } from "./sections";

it("examSections: loose questions first, then one part per passage, every question once (S2-07 AC1)", () => {
  const q = (id: string, passage: string | null = null) => ({ id, passage });
  const parts = examSections([q("1", "P"), q("2"), q("3", "P "), q("4", "R"), q("5", " ")]);
  expect(parts.map((p) => [p.passage, p.questions.map((x) => x.id).join("")])).toEqual([[null, "25"], ["P", "13"], ["R", "4"]]);
  expect(examSections([q("1", "P")])).toHaveLength(1);
  expect(examSections([])).toEqual([]);
});
