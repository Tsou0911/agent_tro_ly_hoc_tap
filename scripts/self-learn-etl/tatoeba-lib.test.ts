import { describe, expect, it } from "vitest";
import { defect, parts, replyRows, showsVi } from "./tatoeba-lib.mjs";

const gap = { id: "de-1", kind: "gap", ok: true, lang: "de-DE", level: "A1", s: "Ich habe eine schöne Wohnung.", word: "Wohnung", vi: "Tôi có một căn hộ đẹp.", meaning: "căn hộ", pos: "danh từ", wrong: ["Woche", "Sonne", "Stimme"], why: "Đẹp và để ở là căn hộ." };
const q = { kind: "gap", s: "駅まで歩きます。", word: "まで", wrong: ["から", "より", "ので"], vi: "Tôi đi bộ đến ga.", why: "Điểm đến đi với まで." };
const lesson = {
  id: "ja-g-1", key: "k", kind: "lesson", ok: true, lang: "ja-JP", level: "N5", title_vi: "Từ … đến …", pattern: "～から～まで", summary: "Nói phạm vi.", body: "1. Cách ghép: danh từ đứng trước.",
  source: "", given: [{ s: "東京から大阪まで行きます。" }, { s: "九時から五時まで働きます。" }],
  examples: [{ s: "東京から大阪まで行きます。", pinyin: "とうきょうからおおさかまでいきます。", vi: "Đi từ Tokyo đến Osaka." }, { s: "九時から五時まで働きます。", pinyin: "くじからごじまではたらきます。", vi: "Làm từ 9 giờ đến 5 giờ." }],
  questions: [q, q, { kind: "choose", right: "駅まで歩きます。", wrong: ["駅まで歩くます。", "駅まで歩います。", "駅まで歩けます。か"], vi: "Tôi đi bộ đến ga.", why: "Động từ chia đúng." }, { ...q, word: "ない" }],
};

describe("the code check of written items (S2-16)", () => {
  it("accepts a complete word and refuses one with a part missing", () => {
    expect(defect(gap)).toBeNull();
    expect(defect({ ...gap, ok: false })).toBe("dropped by the writer");
    expect(defect({ ...gap, vi: "" })).toBe("missing text");
    expect(defect({ ...gap, meaning: "" })).toBeTruthy();
    expect(defect({ ...gap, pos: "" })).toBe("missing part of speech");
    expect(defect({ ...gap, why: "Because it is a flat." })).toBe("explanation is not Vietnamese");
    expect(defect({ ...gap, wrong: ["Woche", "Sonne", "wohnung"] })).toBe("repeated option");
    expect(defect({ ...gap, word: "Haus" })).toBe("word is not in the sentence once");
    expect(defect({ ...gap, lang: "ja-JP", level: "N5" })).toBe("missing pinyin");
  });

  it("keeps a lesson only with examples copied from its source and three usable questions", () => {
    expect(defect(lesson)).toBeNull();
    expect(parts(lesson).map((p: { id: string }) => p.id)).toEqual(["ja-g-1#0", "ja-g-1#1", "ja-g-1#2"]);
    expect(defect({ ...lesson, given: lesson.given.slice(1) })).toBe("an example is not in the source");
    expect(defect({ ...lesson, examples: lesson.examples.map((e) => ({ ...e, pinyin: "" })) })).toBe("missing reading");
    expect(defect({ ...lesson, questions: lesson.questions.slice(0, 2) })).toBe("needs 3 usable questions");
  });

  it("takes synonyms and relatives only from the dictionary entry (S2-17)", () => {
    const related = { id: "rel-x", kind: "related", ok: true, lang: "en-US", level: "B1", word: "warranty", given: ["guarantee", "warrant"], synonyms: [{ w: "guarantee", vi: "sự bảo đảm" }], family: [{ w: "warrant", pos: "động từ", vi: "bảo đảm" }], wrong: ["window", "river", "salad"] };
    expect(defect(related)).toBeNull();
    expect(defect({ ...related, given: ["guarantee"] })).toBe("a word is not in the dictionary entry");
    expect(defect({ ...related, family: [{ w: "warrant", vi: "bảo đảm" }] })).toBe("missing text");
    expect(defect({ ...related, wrong: ["window", "river", "guarantee"] })).toBe("repeated option");
  });

  it("shows the translation next to the gap to beginners only", () => {
    expect(["HSK3", "N3", "TOPIK I", "A2"].every(showsVi)).toBe(true);
    expect(["HSK4", "N2", "TOPIK II", "B1"].some(showsVi)).toBe(false);
  });

  it("refuses a checker's reply whose report cannot be matched to an item", () => {
    expect(replyRows('Đây: [{"id":"a","problem":""},{"id":"b","problem":"sai nghĩa"}]', ["a", "b"]).get("b").problem).toBe("sai nghĩa");
    expect(replyRows("[]", ["a"]).size).toBe(0); // nobody is checked, so nothing is saved
    expect(() => replyRows('[{"id":"a#2","problem":"sai"}]', ["a"])).toThrow("unknown ids: a#2");
    expect(() => replyRows('[{"id":"a","problem":"sai"},{"id":"a","problem":""}]', ["a"])).toThrow("an id twice");
  });
});
