import { describe, expect, it } from "vitest";
import { pickPractice } from "./adaptive";

const aim = (title: string, targets: Partial<{ target_listening: number; target_writing: number; target_speaking_mins: number }>) =>
  ({ title, target_listening: 0, target_writing: 0, target_speaking_mins: 0, ...targets });

describe("pickPractice (C-35)", () => {
  it("no data: starts with listening at the starting level and no topic", () => {
    expect(pickPractice([], [])).toEqual({ mode: "listening", level: "starting", topic: null, reason_code: "start" });
  });

  it("picks the weakest practicable skill and ignores reading / grammar_vocab", () => {
    const pick = pickPractice([
      { skill: "listening", mastery_prob: 0.8 }, { skill: "speaking", mastery_prob: 0.5 },
      { skill: "writing", mastery_prob: 0.6 }, { skill: "reading", mastery_prob: 0.1 }, { skill: "grammar_vocab", mastery_prob: 0.05 },
    ], []);
    expect(pick).toEqual({ mode: "speaking", level: "progressing", topic: null, reason_code: "weakest" });
  });

  it("an unrecorded skill counts as baseline (25%) and beats a practiced one", () => {
    const pick = pickPractice([{ skill: "listening", mastery_prob: 0.34 }, { skill: "speaking", mastery_prob: 0.4 }], []);
    expect(pick).toMatchObject({ mode: "writing", level: "starting", reason_code: "weakest" });
  });

  it("ties (same %) go to the least recently practiced skill, never-practiced first", () => {
    const mastery = [{ skill: "listening", mastery_prob: 0.5 }, { skill: "speaking", mastery_prob: 0.504 }, { skill: "writing", mastery_prob: 0.5 }];
    const sessions = [
      { mode: "listening", created_at: "2026-12-16T08:00:00Z" },
      { mode: "speaking", created_at: "2026-12-10T08:00:00Z" },
      { mode: "writing", created_at: "2026-12-12T08:00:00Z" },
      { mode: "speaking", created_at: "2026-12-11T08:00:00Z" },
    ];
    expect(pickPractice(mastery, sessions)).toMatchObject({ mode: "speaking", reason_code: "least_practiced" });
    expect(pickPractice(mastery, sessions.slice(0, 2))).toMatchObject({ mode: "writing", reason_code: "least_practiced" });
  });

  it("is deterministic: input order does not change the pick", () => {
    const mastery = [{ skill: "writing", mastery_prob: 0.3 }, { skill: "listening", mastery_prob: 0.3 }, { skill: "speaking", mastery_prob: 0.3 }];
    expect(pickPractice(mastery, [])).toEqual(pickPractice([...mastery].reverse(), []));
    expect(pickPractice(mastery, []).mode).toBe("listening");
  });

  it("level bands follow the mastery bands: <40 starting, <75 progressing, else solid", () => {
    const only = (p: number) => pickPractice([
      { skill: "listening", mastery_prob: p }, { skill: "speaking", mastery_prob: 0.98 }, { skill: "writing", mastery_prob: 0.98 },
    ], []).level;
    expect([only(0.05), only(0.394), only(0.4), only(0.744), only(0.75), only(0.97)])
      .toEqual(["starting", "starting", "progressing", "progressing", "solid", "solid"]);
  });

  it("topic comes from an active aim that targets the picked skill, else null", () => {
    const mastery = [{ skill: "listening", mastery_prob: 0.9 }, { skill: "speaking", mastery_prob: 0.9 }];
    const aims = [aim("Mỗi ngày luyện nghe", { target_listening: 1 }), aim("  Unit 3: Travel emails  ", { target_writing: 2 })];
    expect(pickPractice(mastery, [], aims).topic).toBe("Unit 3: Travel emails");
    expect(pickPractice(mastery, [], [aims[0]]).topic).toBeNull();
    expect(pickPractice(mastery, [], [aim("x".repeat(200), { target_writing: 1 })]).topic).toHaveLength(120);
  });

  it("bad numbers fall back to baseline instead of NaN ordering", () => {
    const pick = pickPractice([{ skill: "listening", mastery_prob: Number.NaN }, { skill: "speaking", mastery_prob: 0.2 }],
      [{ mode: "writing", created_at: "not a date" }]);
    expect(pick).toMatchObject({ mode: "speaking", level: "starting", reason_code: "weakest" });
  });
});
