import type { TimedText } from "@/lib/llm/client";

/**
 * M8-07: speech timing features and the READ_ALOUD signal (PLATFORM_DESIGN §3.3): a spoken answer read from a
 * script tends to be fast and evenly paced. Pure code; the decision stays with the teacher (rule 13).
 */
export const MIN_SPEECH_WORDS = 30;
export const MIN_BASELINE = 2;
export const FAST_FACTOR = 1.5;
/** Coefficient of variation of pauses below this counts as "very even". */
export const EVEN_PAUSES_CV = 0.35;

export interface SpeechFeatures { wpm: number; pause_mean_ms: number; pause_cv: number; words: number }

const round = (x: number) => Math.round(x * 100) / 100;

/** Words per minute over the spoken span and the spread of pauses between STT segments; null if too short. */
export function speechFeatures(segments: TimedText[]): SpeechFeatures | null {
  const parts = [...segments].filter((s) => s.end_ms > s.start_ms).sort((a, b) => a.start_ms - b.start_ms);
  const words = parts.reduce((n, s) => n + (s.text.match(/\p{L}+(?:['’-]\p{L}+)*/gu) ?? []).length, 0);
  if (words < MIN_SPEECH_WORDS || parts.length < 3) return null;
  const spanMs = parts[parts.length - 1].end_ms - parts[0].start_ms;
  const pauses = parts.slice(1).map((s, i) => Math.max(0, s.start_ms - parts[i].end_ms));
  const mean = pauses.reduce((a, b) => a + b, 0) / pauses.length;
  const sd = Math.sqrt(pauses.reduce((a, p) => a + (p - mean) ** 2, 0) / pauses.length);
  return { wpm: round(words / (spanMs / 60_000)), pause_mean_ms: Math.round(mean), pause_cv: round(mean > 0 ? sd / mean : 0), words };
}

export type ReadAloud =
  | { status: "insufficient"; samples: number }
  | { status: "ok"; samples: number; flagged: boolean; wpm: number; baseline_wpm: number; pause_cv: number };

/** Flagged when pauses are very even AND the pace is above 1.5 × the student's own median pace (needs 2+ samples). */
export function readAloud(baseline: SpeechFeatures[], sample: SpeechFeatures): ReadAloud {
  if (baseline.length < MIN_BASELINE) return { status: "insufficient", samples: baseline.length };
  const sorted = baseline.map((b) => b.wpm).sort((a, b) => a - b);
  const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  return {
    status: "ok", samples: baseline.length, wpm: sample.wpm, baseline_wpm: round(median), pause_cv: sample.pause_cv,
    flagged: sample.pause_cv < EVEN_PAUSES_CV && sample.wpm > median * FAST_FACTOR,
  };
}
