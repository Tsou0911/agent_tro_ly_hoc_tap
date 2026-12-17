import { describe, expect, it } from "vitest";
import { styleFeatures, styleShift } from "./style";

const simple = (n: number) => Array.from({ length: n }, (_, i) =>
  `I like my school. My friend is nice. We play ball after class ${i}. It is fun.`).join(" ");
const complex = Array.from({ length: 6 }, () =>
  "Although contemporary educational institutions increasingly emphasise collaborative methodologies, which purportedly cultivate interpersonal competencies, considerable scepticism persists regarding their measurable effectiveness, particularly whenever standardised assessments determine institutional funding.").join(" ");

describe("style features and STYLE_SHIFT (M8-06)", () => {
  it("needs at least 50 words and describes sentence length, vocabulary and clauses", () => {
    expect(styleFeatures("Too short to judge.")).toBeNull();
    const f = styleFeatures(simple(4))!;
    expect(f.avg_sentence_len).toBeGreaterThan(3);
    expect(f.avg_sentence_len).toBeLessThan(6);
    expect(f.long_word_rate).toBeLessThan(0.1);
    const c = styleFeatures(complex)!;
    expect(c.avg_word_len).toBeGreaterThan(f.avg_word_len + 3);
    expect(c.subordinate_rate).toBe(1);
  });

  it("reports insufficient data under 3 samples and flags a text far from the student's own style", () => {
    const own = [simple(4), simple(5), simple(6)].map((t) => styleFeatures(t)!);
    expect(styleShift(own.slice(0, 2), own[0])).toEqual({ status: "insufficient", samples: 2 });
    const same = styleShift(own, styleFeatures(simple(7))!);
    expect(same).toMatchObject({ status: "ok", flagged: false });
    const shifted = styleShift(own, styleFeatures(complex)!);
    expect(shifted).toMatchObject({ status: "ok", samples: 3, flagged: true });
    if (shifted.status === "ok") {
      expect(shifted.distance).toBeGreaterThan(2.5);
      expect(shifted.evidence).toHaveLength(3);
    }
  });
});
