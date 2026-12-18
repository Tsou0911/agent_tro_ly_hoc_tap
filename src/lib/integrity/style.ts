/**
 * M8-06: writing-style features and the STYLE_SHIFT signal (PLATFORM_DESIGN §3.3). Pure code, no LLM (rule 13):
 * only these numbers are stored as a baseline, never the student's text.
 */
export const MIN_WORDS = 50;
export const MIN_SAMPLES = 3;
export const SHIFT_THRESHOLD = 2.5;

export interface StyleFeatures {
  avg_sentence_len: number; sentence_len_sd: number; ttr: number; avg_word_len: number
  long_word_rate: number; comma_rate: number; subordinate_rate: number
}
const KEYS: (keyof StyleFeatures)[] = ["avg_sentence_len", "sentence_len_sd", "ttr", "avg_word_len", "long_word_rate", "comma_rate", "subordinate_rate"];
// shortcut: English subordinators only (the default target language); other languages need their own list.
const SUBORDINATE = /\b(because|although|though|which|whom|whose|when|while|whereas|unless|since|if|after|before|until)\b/i;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) => { const m = mean(xs); return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, xs.length - 1)); };
const round = (x: number) => Math.round(x * 1000) / 1000;

/** Features of one text, or null below MIN_WORDS (too short to say anything). */
export function styleFeatures(text: string): StyleFeatures | null {
  const words = text.match(/\p{L}+(?:['’-]\p{L}+)*/gu) ?? [];
  if (words.length < MIN_WORDS) return null;
  const sentences = text.split(/[.!?…]+(?:\s+|$)|\n+/).map((s) => s.trim()).filter((s) => /\p{L}/u.test(s));
  const lengths = sentences.map((s) => (s.match(/\p{L}+(?:['’-]\p{L}+)*/gu) ?? []).length);
  const window = words.slice(0, 100).map((w) => w.toLowerCase()); // fixed window so text length does not move the ratio
  return {
    avg_sentence_len: round(mean(lengths)),
    sentence_len_sd: round(sd(lengths)),
    ttr: round(new Set(window).size / window.length),
    avg_word_len: round(mean(words.map((w) => w.length))),
    long_word_rate: round(words.filter((w) => w.length >= 7).length / words.length),
    comma_rate: round((text.match(/,/g) ?? []).length / sentences.length),
    subordinate_rate: round(sentences.filter((s) => SUBORDINATE.test(s)).length / sentences.length),
  };
}

export type StyleShift =
  | { status: "insufficient"; samples: number }
  | { status: "ok"; samples: number; distance: number; flagged: boolean; evidence: { feature: keyof StyleFeatures; value: number; mean: number; z: number }[] };

/** Root-mean-square z-score of the exam text against the student's baseline; flagged above 2.5 (needs ≥ 3 samples). */
export function styleShift(baseline: StyleFeatures[], sample: StyleFeatures): StyleShift {
  if (baseline.length < MIN_SAMPLES) return { status: "insufficient", samples: baseline.length };
  const zs = KEYS.map((feature) => {
    const values = baseline.map((b) => b[feature]);
    const m = mean(values);
    // Floor the spread: a student whose samples happen to agree exactly must not turn tiny changes into huge z.
    const spread = Math.max(sd(values), Math.abs(m) * 0.1, 0.05);
    return { feature, value: sample[feature], mean: round(m), z: round((sample[feature] - m) / spread) };
  });
  const distance = round(Math.sqrt(mean(zs.map((z) => z.z ** 2))));
  return {
    status: "ok", samples: baseline.length, distance, flagged: distance > SHIFT_THRESHOLD,
    evidence: [...zs].sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 3),
  };
}
