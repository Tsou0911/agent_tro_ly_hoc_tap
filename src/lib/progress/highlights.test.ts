import { describe, expect, it } from "vitest";
import { addHighlight, findUnmarked, MAX_HIGHLIGHTS, parseHighlights, removeHighlight, segments, serializeHighlights, trimRange, type Color, type Highlight } from "./highlights";

const mark = (start: number, end: number, color: Color = "yellow"): Highlight => ({ start, end, color });

describe("highlights (M9-03)", () => {
  it("keeps ranges sorted and apart; the newest colour wins where they overlap", () => {
    expect(addHighlight([mark(10, 20)], mark(0, 5, "pink"))).toEqual([mark(0, 5, "pink"), mark(10, 20)]);
    expect(addHighlight([mark(0, 20)], mark(5, 10, "green"))).toEqual([mark(0, 5), mark(5, 10, "green"), mark(10, 20)]);
    expect(addHighlight([mark(0, 5), mark(6, 9, "pink"), mark(12, 20)], mark(3, 15, "green"))).toEqual([mark(0, 3), mark(3, 15, "green"), mark(15, 20)]);
    expect(addHighlight([mark(0, 10), mark(12, 20)], mark(8, 14))).toEqual([mark(0, 20)]);
    expect(addHighlight([mark(0, 10)], mark(5, 5))).toEqual([mark(0, 10)]);
  });

  it("stops at 200 ranges and removes one by position", () => {
    const full = Array.from({ length: MAX_HIGHLIGHTS }, (_, i) => mark(i * 10, i * 10 + 5));
    expect(addHighlight(full, mark(6, 8))).toBe(full);
    expect(addHighlight(full, mark(0, 5, "pink"))).toHaveLength(MAX_HIGHLIGHTS);
    expect(removeHighlight([mark(0, 5), mark(5, 9)], 5)).toEqual([mark(0, 5)]);
  });

  it("AC5: broken or foreign storage reads as no highlights", () => {
    const good = [mark(0, 5), mark(5, 9, "pink")];
    expect(parseHighlights(serializeHighlights(good, 20), 20)).toEqual(good);
    for (const raw of [null, "", "{", "null", "[]", '{"len":20}', '{"len":20,"items":[null]}', serializeHighlights(good, 21),
      ...[[mark(0, 21)], [mark(-1, 3)], [mark(3, 3)], [mark(5, 9), mark(0, 5)], [mark(0, 5), mark(4, 9)], [mark(0.5, 3)], [mark(0, 3, "red" as Color)]].map((items) => serializeHighlights(items, 20)),
    ]) expect(parseHighlights(raw, 20), String(raw)).toEqual([]);
  });

  it("segments join back into the text, also for Han characters and emoji", () => {
    for (const text of ["The history of glass.", "玻璃的历史很长。𠮷野家", "ガラスの歴史👩‍🎓です"]) {
      const list = [mark(0, 2), mark(3, 6, "green"), mark(6, text.length, "pink")];
      expect(segments(text, list).map((piece) => piece.text).join("")).toBe(text);
      expect(segments(text, list).filter((piece) => piece.color)).toHaveLength(3);
    }
    expect(segments("abc", [])).toEqual([{ text: "abc", start: 0 }]);
  });

  it("trims a selection and never cuts a character in half", () => {
    expect(trimRange("a glass  b", 1, 9)).toEqual({ start: 2, end: 7 });
    expect(trimRange("a   b", 1, 4)).toBeNull();
    const text = "在𠮷野家";
    expect(trimRange(text, 2, 4)).toEqual({ start: 1, end: 4 });
    expect(trimRange(text, 0, 2)).toEqual({ start: 0, end: 3 });
  });

  it("AC6: finds the next unmarked occurrence of a typed word", () => {
    const text = "Glass is old. glass (glass) is clear.";
    expect(findUnmarked(text, [], "glass")).toEqual({ start: 0, end: 5 });
    expect(findUnmarked(text, [mark(0, 5), mark(16, 18)], " glass ")).toEqual({ start: 21, end: 26 });
    expect(findUnmarked(text, [], "(glass)")).toEqual({ start: 20, end: 27 });
    expect([findUnmarked(text, [], "stone"), findUnmarked(text, [], " ")]).toEqual([null, null]);
  });
});
