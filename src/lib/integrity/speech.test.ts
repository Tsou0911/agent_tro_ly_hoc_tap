import { describe, expect, it } from "vitest";
import { readAloud, speechFeatures } from "./speech";

/** `n` segments of `words` words each, `len` ms long, separated by the given pauses (cycled). */
function speech(n: number, words: number, len: number, pauses: number[]) {
  let t = 0;
  return Array.from({ length: n }, (_, i) => {
    const seg = { start_ms: t, end_ms: t + len, text: Array.from({ length: words }, () => "word").join(" ") };
    t += len + pauses[i % pauses.length];
    return seg;
  });
}

describe("speech features and READ_ALOUD (M8-07)", () => {
  it("needs enough words and measures pace and pause evenness", () => {
    expect(speechFeatures(speech(2, 5, 2000, [500]))).toBeNull();
    const natural = speechFeatures(speech(10, 5, 3000, [300, 1800, 700, 2500]))!;
    expect(natural.words).toBe(50);
    expect(natural.pause_cv).toBeGreaterThan(0.5);
    const even = speechFeatures(speech(10, 8, 2000, [400]))!;
    expect(even.pause_cv).toBe(0);
    expect(even.wpm).toBeGreaterThan(natural.wpm * 1.5);
  });

  it("flags only fast AND evenly paced answers against the student's own baseline", () => {
    const natural = speechFeatures(speech(10, 5, 3000, [300, 1800, 700, 2500]))!;
    const even = speechFeatures(speech(10, 8, 2000, [400]))!;
    expect(readAloud([natural], even)).toEqual({ status: "insufficient", samples: 1 });
    expect(readAloud([natural, natural], even)).toMatchObject({ status: "ok", flagged: true });
    expect(readAloud([natural, natural], natural)).toMatchObject({ status: "ok", flagged: false });
    const slowEven = speechFeatures(speech(10, 5, 3000, [400]))!; // even pauses but normal pace
    expect(readAloud([natural, natural], slowEven)).toMatchObject({ flagged: false });
  });
});
