export type NormalizerProfile = "en-US" | "zh-CN" | "exact";

const SAFE_EN_CONTRACTIONS: ReadonlyArray<[RegExp, string]> = [
  [/\b(it|that|there|what|who|he|she|where|how|here)'s (?=(been|got)\b)/g, "$1 has "],
  [/\b(he|she|where|how|here)'s\b/g, "$1 is"],
  [/\b(must|need|might)n't\b/g, "$1 not"],
  [/\b(it|that|there|who)'ll\b/g, "$1 will"],
  [/\bcan not\b(?! only)/g, "cannot"],
  [/\bi'm\b/g, "i am"],
  [/\byou're\b/g, "you are"],
  [/\bwe're\b/g, "we are"],
  [/\bthey're\b/g, "they are"],
  [/\bi've\b/g, "i have"],
  [/\byou've\b/g, "you have"],
  [/\bwe've\b/g, "we have"],
  [/\bthey've\b/g, "they have"],
  [/\bi'll\b/g, "i will"],
  [/\byou'll\b/g, "you will"],
  [/\bhe'll\b/g, "he will"],
  [/\bshe'll\b/g, "she will"],
  [/\bwe'll\b/g, "we will"],
  [/\bthey'll\b/g, "they will"],
  [/\bcan't\b/g, "cannot"],
  [/\bwon't\b/g, "will not"],
  [/\bdon't\b/g, "do not"],
  [/\bdoesn't\b/g, "does not"],
  [/\bdidn't\b/g, "did not"],
  [/\bisn't\b/g, "is not"],
  [/\baren't\b/g, "are not"],
  [/\bwasn't\b/g, "was not"],
  [/\bweren't\b/g, "were not"],
  [/\bhaven't\b/g, "have not"],
  [/\bhasn't\b/g, "has not"],
  [/\bhadn't\b/g, "had not"],
  [/\bwouldn't\b/g, "would not"],
  [/\bshouldn't\b/g, "should not"],
  [/\bcouldn't\b/g, "could not"],
  [/\blet's\b/g, "let us"],
  [/\bthat's\b/g, "that is"],
  [/\bthere's\b/g, "there is"],
  [/\bwhat's\b/g, "what is"],
  [/\bwho's\b/g, "who is"],
  [/\bit's\b/g, "it is"],
];

const FULL_WIDTH_PUNCT_MAP: Record<string, string> = {
  "，": ",",
  "。": ".",
  "！": "!",
  "？": "?",
  "；": ";",
  "：": ":",
  "（": "(",
  "）": ")",
  "【": "[",
  "】": "]",
  "“": '"',
  "”": '"',
  "‘": "'",
  "’": "'",
  "、": ",",
};

/**
 * Normalizes an en-US answer: NFKC, lowercase, smart-quote fold, safe contraction expansion,
 * punctuation stripping, and collapsed whitespace.
 */
export function normalizeEnUs(raw: string): string {
  let s = raw
    .replace(/[’‘`´ʼ′]/g, "'") // before NFKC, which splits ´ into a space and an accent
    .normalize("NFKC")
    .replace(/[“”]/g, '"')
    .toLowerCase()
    .trim();
  for (const [pattern, replacement] of SAFE_EN_CONTRACTIONS) {
    s = s.replace(pattern, replacement);
  }
  s = s
    .replace(/[.,!?;:"()[\]{}—–-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^'(.*)'$/, "$1")
    .trim();
  return s;
}

/**
 * Normalizes a zh-CN (Simplified Chinese) answer:
 * - NFKC + full-width → half-width punctuation normalization
 * - Strips stray spaces between Hanzi characters and around punctuation
 * - Removes punctuation for deterministic comparison while keeping Hanzi & Latin intact
 */
export function normalizeZhCn(raw: string): string {
  let s = raw.normalize("NFKC").trim();
  s = s.replace(/[，。！？；：（）【】“”‘’、]/g, (ch) => FULL_WIDTH_PUNCT_MAP[ch] ?? ch);
  // Remove spaces adjacent to Hanzi characters so "我 很 好" → "我很好"
  s = s.replace(/(?<=[\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu, "");
  s = s.replace(/\s*([,.!?;:()[\]"'])\s*/g, "$1");
  // Strip punctuation for answer comparison
  s = s.replace(/[,.!?;:()[\]"'·—–「」『』《》-]/g, "");
  s = s.replace(/(?<=[\p{Script=Han}])\s+(?=[\p{Script=Han}])/gu, "");
  return s.replace(/\s+/g, " ").toLowerCase().trim();
}

/** Strips Pinyin tone marks (e.g. "nǐ hǎo" → "ni hao", "lǚxíng" → "lvxing") for searchable keywords. */
export function stripPinyinTones(pinyin: string): string {
  return pinyin
    .replace(/[ǖǘǚǜü]/gi, "v")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeAnswer(raw: string, profile: NormalizerProfile): string {
  if (profile === "en-US") return normalizeEnUs(raw);
  if (profile === "zh-CN") return normalizeZhCn(raw);
  return raw.normalize("NFKC").trim();
}

/** Normalizes each token in an explicit token array (never whitespace-splits Chinese). */
export function normalizeTokenArray(tokens: readonly string[], profile: NormalizerProfile): string[] {
  return tokens.map((token) => normalizeAnswer(token, profile)).filter((token) => token.length > 0);
}
