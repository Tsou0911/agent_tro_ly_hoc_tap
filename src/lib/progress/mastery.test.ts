import { describe, expect, it } from "vitest";
import {
  BASELINE_MASTERY,
  MAX_MASTERY,
  MIN_MASTERY,
  SKILLS,
  buildSkillMasterySummary,
  computeNextMastery,
  masteryLevelLabel,
  practiceModeToSkill,
} from "./mastery";

describe("SKILLS metadata and practiceModeToSkill", () => {
  it("exposes all 5 skills with expected Vietnamese labels", () => {
    expect(SKILLS).toEqual([
      { skill: "listening", label: "Nghe hiểu" },
      { skill: "speaking", label: "Nói phản xạ" },
      { skill: "reading", label: "Đọc tài liệu" },
      { skill: "writing", label: "Viết diễn đạt" },
      { skill: "grammar_vocab", label: "Ngữ pháp & Từ vựng" },
    ]);
  });

  it("maps every practice mode to its target skill", () => {
    expect(practiceModeToSkill("listening")).toBe("listening");
    expect(practiceModeToSkill("speaking")).toBe("speaking");
    expect(practiceModeToSkill("writing")).toBe("writing");
    expect(practiceModeToSkill("image")).toBe("grammar_vocab");
  });
});

describe("computeNextMastery", () => {
  it("initializes from baseline 0.25 when currentProb is missing", () => {
    expect(computeNextMastery(undefined, { completed: false })).toBe(BASELINE_MASTERY);
    expect(computeNextMastery(null, { completed: false })).toBe(BASELINE_MASTERY);
    expect(computeNextMastery(Number.NaN, { completed: false })).toBe(BASELINE_MASTERY);

    const afterNull = computeNextMastery(null, { completed: true });
    const afterUndefined = computeNextMastery(undefined, { completed: true });
    expect(afterNull).toBeGreaterThan(BASELINE_MASTERY);
    expect(afterNull).toBe(afterUndefined);
  });

  it("gains monotonically across repeated practice completions", () => {
    let prob: number | undefined;
    for (let i = 0; i < 8; i += 1) {
      const next = computeNextMastery(prob, { completed: true, durationSeconds: 180 });
      expect(next).toBeGreaterThan(prob ?? BASELINE_MASTERY);
      expect(next).toBeLessThanOrEqual(MAX_MASTERY);
      prob = next;
    }
  });

  it("shows diminishing returns as mastery approaches ceiling", () => {
    const lowStart = 0.25;
    const midStart = 0.55;
    const highStart = 0.85;

    const lowGain = computeNextMastery(lowStart, { completed: true, durationSeconds: 150 }) - lowStart;
    const midGain = computeNextMastery(midStart, { completed: true, durationSeconds: 150 }) - midStart;
    const highGain = computeNextMastery(highStart, { completed: true, durationSeconds: 150 }) - highStart;

    expect(lowGain).toBeGreaterThan(midGain);
    expect(midGain).toBeGreaterThan(highGain);
    expect(highGain).toBeGreaterThan(0);
  });

  it("clamps outputs within [0.05, 0.98] and rounds to 4 decimals", () => {
    expect(computeNextMastery(-0.5, { completed: false })).toBe(MIN_MASTERY);
    expect(computeNextMastery(0, { completed: false })).toBe(MIN_MASTERY);
    expect(computeNextMastery(1.5, { completed: false })).toBe(MAX_MASTERY);
    expect(computeNextMastery(0.98, { completed: true, durationSeconds: 600 })).toBe(MAX_MASTERY);
    expect(computeNextMastery(0.05, { completed: true, scorePct: 0 })).toBe(MIN_MASTERY);
    expect(computeNextMastery(0.98, { completed: true, scorePct: 100 })).toBe(MAX_MASTERY);

    const result = computeNextMastery(0.3333, { completed: true, durationSeconds: 123 });
    expect(Number(result.toFixed(4))).toBe(result);
  });

  it("weights toward scorePct / 100 when scorePct is provided", () => {
    const boosted = computeNextMastery(0.25, { completed: true, scorePct: 100 });
    expect(boosted).toBe(0.4375);

    const lowered = computeNextMastery(0.8, { completed: true, scorePct: 20 });
    expect(lowered).toBe(0.65);

    const clampedHighScore = computeNextMastery(0.5, { completed: true, scorePct: 140 });
    expect(clampedHighScore).toBe(computeNextMastery(0.5, { completed: true, scorePct: 100 }));

    const clampedLowScore = computeNextMastery(0.5, { completed: true, scorePct: -20 });
    expect(clampedLowScore).toBe(computeNextMastery(0.5, { completed: true, scorePct: 0 }));
  });

  it("scales practice step smoothly with durationSeconds and caps saturation", () => {
    const quick = computeNextMastery(0.25, { completed: true, durationSeconds: 0 });
    const medium = computeNextMastery(0.25, { completed: true, durationSeconds: 150 });
    const full = computeNextMastery(0.25, { completed: true, durationSeconds: 300 });
    const extraLong = computeNextMastery(0.25, { completed: true, durationSeconds: 3600 });

    expect(quick).toBeGreaterThan(0.25);
    expect(medium).toBeGreaterThan(quick);
    expect(full).toBeGreaterThan(medium);
    expect(extraLong).toBe(full);
  });
});

describe("masteryLevelLabel", () => {
  it("returns Vietnamese labels and integer percentages across thresholds", () => {
    expect(masteryLevelLabel(0)).toEqual({ level: "starting", label: "Khởi động", pct: 0 });
    expect(masteryLevelLabel(0.25)).toEqual({ level: "starting", label: "Khởi động", pct: 25 });
    expect(masteryLevelLabel(0.39)).toEqual({ level: "starting", label: "Khởi động", pct: 39 });
    expect(masteryLevelLabel(0.396)).toEqual({ level: "progressing", label: "Đang tiến bộ", pct: 40 });
    expect(masteryLevelLabel(0.4)).toEqual({ level: "progressing", label: "Đang tiến bộ", pct: 40 });
    expect(masteryLevelLabel(0.74)).toEqual({ level: "progressing", label: "Đang tiến bộ", pct: 74 });
    expect(masteryLevelLabel(0.75)).toEqual({ level: "solid", label: "Vững vàng", pct: 75 });
    expect(masteryLevelLabel(0.98)).toEqual({ level: "solid", label: "Vững vàng", pct: 98 });
    expect(masteryLevelLabel(1.5)).toEqual({ level: "solid", label: "Vững vàng", pct: 100 });
    expect(masteryLevelLabel(-0.2)).toEqual({ level: "starting", label: "Khởi động", pct: 0 });
    expect(masteryLevelLabel(Number.NaN)).toEqual({ level: "starting", label: "Khởi động", pct: 0 });
  });
});

describe("buildSkillMasterySummary", () => {
  it("returns all 5 skills using baseline for missing records", () => {
    const summary = buildSkillMasterySummary([
      { skill: "listening", mastery_prob: 0.78, updated_at: "2026-11-26T00:00:00Z" },
      { skill: "writing", mastery_prob: 0.45, updated_at: null },
    ]);

    expect(summary).toHaveLength(5);
    expect(summary[0]).toEqual({
      skill: "listening",
      label: "Nghe hiểu",
      prob: 0.78,
      pct: 78,
      level: "solid",
      levelLabel: "Vững vàng",
      hasRecord: true,
      updatedAt: "2026-11-26T00:00:00Z",
    });
    expect(summary[1]).toEqual({
      skill: "speaking",
      label: "Nói phản xạ",
      prob: 0.25,
      pct: 25,
      level: "starting",
      levelLabel: "Khởi động",
      hasRecord: false,
      updatedAt: null,
    });
    expect(summary[3]).toEqual({
      skill: "writing",
      label: "Viết diễn đạt",
      prob: 0.45,
      pct: 45,
      level: "progressing",
      levelLabel: "Đang tiến bộ",
      hasRecord: true,
      updatedAt: null,
    });
  });
});
