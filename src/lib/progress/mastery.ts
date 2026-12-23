import { vi } from "../i18n/vi";
import type { PracticeMode, Row } from "@/types/database";

export type Skill = Row<"skill_mastery">["skill"];
export type MasteryLevel = keyof typeof vi.mastery.levels;

export interface SkillMeta {
  readonly skill: Skill;
  readonly label: string;
}

export interface MasterySignal {
  completed: boolean;
  durationSeconds?: number;
  scorePct?: number | null;
}

export interface SkillMasteryInput {
  skill: Skill | string;
  mastery_prob: number;
  updated_at?: string | null;
}

export interface SkillMasterySummary {
  skill: Skill;
  label: string;
  prob: number;
  pct: number;
  level: MasteryLevel;
  levelLabel: string;
  hasRecord: boolean;
  updatedAt: string | null;
}

export const BASELINE_MASTERY = 0.25;
export const MIN_MASTERY = 0.05;
export const MAX_MASTERY = 0.98;

const DEFAULT_PRACTICE_STEP = 0.1;
const MIN_PRACTICE_STEP = 0.06;
const MAX_PRACTICE_STEP = 0.14;
const FULL_DURATION_SECONDS = 300;
const SCORE_WEIGHT = 0.25;

export const SKILLS: readonly SkillMeta[] = [
  { skill: "listening", label: vi.mastery.skills.listening },
  { skill: "speaking", label: vi.mastery.skills.speaking },
  { skill: "reading", label: vi.mastery.skills.reading },
  { skill: "writing", label: vi.mastery.skills.writing },
  { skill: "grammar_vocab", label: vi.mastery.skills.grammar_vocab },
] as const;

const MODE_TO_SKILL: Record<PracticeMode, Skill> = {
  listening: "listening",
  speaking: "speaking",
  writing: "writing",
  image: "grammar_vocab",
  reading: "reading",
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function practiceStep(durationSeconds?: number): number {
  if (durationSeconds === undefined || !Number.isFinite(durationSeconds)) {
    return DEFAULT_PRACTICE_STEP;
  }
  const safeDuration = Math.max(0, durationSeconds);
  const ratio = Math.min(1, safeDuration / FULL_DURATION_SECONDS);
  return MIN_PRACTICE_STEP + (MAX_PRACTICE_STEP - MIN_PRACTICE_STEP) * ratio;
}

/** Maps a practice mode to its corresponding tracked skill. */
export function practiceModeToSkill(mode: PracticeMode): Skill {
  return MODE_TO_SKILL[mode];
}

/**
 * Computes the next deterministic mastery probability in [0.05, 0.98],
 * rounded to 4 decimals using an EWMA / diminishing-returns step update.
 */
export function computeNextMastery(
  currentProb: number | null | undefined,
  signal: MasterySignal,
): number {
  const base =
    currentProb === null || currentProb === undefined || !Number.isFinite(currentProb)
      ? BASELINE_MASTERY
      : clamp(currentProb, MIN_MASTERY, MAX_MASTERY);

  if (!signal.completed) {
    return clamp(round4(base), MIN_MASTERY, MAX_MASTERY);
  }

  let next: number;
  if (signal.scorePct !== null && signal.scorePct !== undefined && Number.isFinite(signal.scorePct)) {
    const scoreTarget = clamp(signal.scorePct, 0, 100) / 100;
    next = (1 - SCORE_WEIGHT) * base + SCORE_WEIGHT * scoreTarget;
  } else {
    const step = practiceStep(signal.durationSeconds);
    next = base + step * (1 - base);
  }

  return clamp(round4(clamp(next, MIN_MASTERY, MAX_MASTERY)), MIN_MASTERY, MAX_MASTERY);
}

/** Returns the rounded integer percentage (0..100), the mastery level and its display label. */
export function masteryLevelLabel(prob: number): { level: MasteryLevel; label: string; pct: number } {
  const safe = Number.isFinite(prob) ? clamp(prob, 0, 1) : 0;
  const pct = Math.round(safe * 100);
  const level: MasteryLevel = pct < 40 ? "starting" : pct < 75 ? "progressing" : "solid";
  return { level, label: vi.mastery.levels[level], pct };
}

/** Builds a complete ordered 5-skill summary, defaulting unrecorded skills to baseline. */
export function buildSkillMasterySummary(
  rows: readonly SkillMasteryInput[],
): SkillMasterySummary[] {
  const bySkill = new Map<string, SkillMasteryInput>();
  for (const row of rows) {
    bySkill.set(row.skill, row);
  }

  return SKILLS.map(({ skill }) => {
    const record = bySkill.get(skill);
    const parsedProb = record !== undefined ? Number(record.mastery_prob) : Number.NaN;
    const prob =
      record !== undefined && Number.isFinite(parsedProb)
        ? clamp(parsedProb, 0, 1)
        : BASELINE_MASTERY;
    const { level, label: levelLabel, pct } = masteryLevelLabel(prob);
    return {
      skill,
      label: vi.mastery.skills[skill], // not SKILLS' copy, taken before the active dictionary is loaded
      prob,
      pct,
      level,
      levelLabel,
      hasRecord: record !== undefined,
      updatedAt: record?.updated_at ?? null,
    };
  });
}
