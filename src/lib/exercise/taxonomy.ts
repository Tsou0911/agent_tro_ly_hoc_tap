import type { SelfLearnLanguageCode } from "../languages";

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];

export const HSK_LEVELS = ["HSK1", "HSK2", "HSK3", "HSK4", "HSK5", "HSK6"] as const;
export type HskLevel = (typeof HSK_LEVELS)[number];

export type LevelSystem = "CEFR" | "HSK";

/** Levels the bank has content for (exercise.test.ts compares them with the seeds). */
export const SELF_LEARN_LEVELS: Record<SelfLearnLanguageCode, readonly string[]> = {
  "en-US": ["A1", "A2", "B1", "B2"],
  "zh-CN": HSK_LEVELS,
};

export function levelSystemFor(language: SelfLearnLanguageCode): LevelSystem {
  return language === "zh-CN" ? "HSK" : "CEFR";
}

export function isValidDisplayLevel(system: LevelSystem, displayLevel: string): boolean {
  if (system === "CEFR") return (CEFR_LEVELS as readonly string[]).includes(displayLevel);
  return (HSK_LEVELS as readonly string[]).includes(displayLevel);
}

/**
 * Returns CEFR level only when the item's native system is CEFR.
 * HSK items keep `cefr_level = null` (no forced 1:1 HSK↔CEFR equivalence).
 */
export function defaultCefrLevel(system: LevelSystem, displayLevel: string): CefrLevel | null {
  if (system === "CEFR" && (CEFR_LEVELS as readonly string[]).includes(displayLevel)) {
    return displayLevel as CefrLevel;
  }
  return null;
}
