import type { SelfLearnLanguageCode } from "../languages";

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];

export const HSK_LEVELS = ["HSK1", "HSK2", "HSK3", "HSK4", "HSK5", "HSK6"] as const;
export type HskLevel = (typeof HSK_LEVELS)[number];

/** Easiest first. The two TOPIK papers, not its six grades: the word source grades beginner, intermediate and advanced. */
export const JLPT_LEVELS = ["N5", "N4", "N3", "N2", "N1"] as const;
export const TOPIK_LEVELS = ["TOPIK I", "TOPIK II"] as const;

export type LevelSystem = "CEFR" | "HSK" | "JLPT" | "TOPIK";

const LEVELS: Record<LevelSystem, readonly string[]> = { CEFR: CEFR_LEVELS, HSK: HSK_LEVELS, JLPT: JLPT_LEVELS, TOPIK: TOPIK_LEVELS };
const SYSTEMS: Record<SelfLearnLanguageCode, LevelSystem> = { "en-US": "CEFR", "zh-CN": "HSK", "ja-JP": "JLPT", "ko-KR": "TOPIK", "de-DE": "CEFR" };
/** Content no open source grades (S2-17). It says so instead of claiming a level, and comes after every level. */
export const UNGRADED = "Chưa xếp cấp";
const ORDER = [...Object.values(LEVELS).flat(), UNGRADED];

/** Sorts level names from easy to hard: N5 comes before N1. */
export const byLevel = (a: string, b: string) => ORDER.indexOf(a) - ORDER.indexOf(b);

/** Levels the bank has content for (exercise.test.ts compares them with the seeds). */
export const SELF_LEARN_LEVELS: Record<SelfLearnLanguageCode, readonly string[]> = {
  "en-US": ["A1", "A2", "B1", "B2", "C1"],
  "zh-CN": HSK_LEVELS,
  "ja-JP": JLPT_LEVELS,
  "ko-KR": TOPIK_LEVELS,
  "de-DE": ["A1", "A2", "B1", "B2"],
};

export function levelSystemFor(language: SelfLearnLanguageCode): LevelSystem {
  return SYSTEMS[language];
}

export function isValidDisplayLevel(system: LevelSystem, displayLevel: string): boolean {
  return displayLevel === UNGRADED || LEVELS[system].includes(displayLevel);
}

/**
 * Returns CEFR level only when the item's native system is CEFR.
 * Items of any other system keep `cefr_level = null` (no forced equivalence with CEFR).
 */
export function defaultCefrLevel(system: LevelSystem, displayLevel: string): CefrLevel | null {
  if (system === "CEFR" && (CEFR_LEVELS as readonly string[]).includes(displayLevel)) {
    return displayLevel as CefrLevel;
  }
  return null;
}
