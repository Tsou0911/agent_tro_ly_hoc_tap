export const MAX_TRANSLATE_CHARS = 300;

// shortcut: misses meanings with only grave/acute marks or none ("nhà", "con"), which then go to AI; mark the meaning in its own column when S2-10 adds content.
/** Letters of Vietnamese that neither pinyin, English nor German uses; wider than isVietnamese(), which misses "yên tĩnh". */
export const hasVietnamese = (text: string) => /[ăâđêôơưãĩõũ\u1EA0-\u1EF9]/iu.test(text.normalize("NFC"));

/** One form for lookups: composed letters and single spaces. */
export const normalizeText = (text: string) => text.normalize("NFC").replace(/\s+/gu, " ").trim();

/** The meaning in a vocabulary title such as "安静 (ān jìng) — yên tĩnh"; null when there is none or it is not Vietnamese. */
export function vocabMeaning(titleVi: string): string | null {
  const meaning = titleVi.split(" — ").slice(1).join(" — ").trim();
  return meaning && hasVietnamese(meaning) ? meaning : null;
}
