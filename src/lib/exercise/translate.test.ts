import { expect, it } from "vitest";
import { normalizeText, vocabMeaning } from "./translate";

it("normalizeText joins lines and composes letters", () => {
  expect(normalizeText("  the\n old\u00a0 bridge ")).toBe("the old bridge");
  expect(normalizeText("cafe\u0301")).toBe("café");
});

it("vocabMeaning takes only a Vietnamese meaning after the dash", () => {
  expect(vocabMeaning("安静 (ān jìng) — yên tĩnh")).toBe("yên tĩnh");
  expect(vocabMeaning("白 (Bái) — surname Bai")).toBeNull();
  expect(vocabMeaning("Từ vựng A1: about (adverb)")).toBeNull();
});
