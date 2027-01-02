import { describe, expect, it } from "vitest";
import { isPlanItemDone, planWeek, vnDate } from "./planner";

const WEEK = "2026-12-14"; // Monday

describe("planWeek (M8-11)", () => {
  it("covers the rest of the week, weakest skill first, with unfinished materials on reading/listening days", () => {
    const items = planWeek({
      weekStart: WEEK, today: "2026-12-16", minutesPerDay: 30,
      mastery: { listening: 0.9, speaking: 0.2, reading: 0.1, writing: 0.5, grammar_vocab: 0 },
      materials: [{ id: "doc1", kind: "document" }, { id: "aud1", kind: "audio" }, { id: "doc2", kind: "transcript" }],
    });
    expect(items).toEqual([
      { day: "2026-12-16", skill: "reading", minutes: 30, material_id: "doc1" },
      { day: "2026-12-17", skill: "speaking", minutes: 30, material_id: null },
      { day: "2026-12-18", skill: "writing", minutes: 30, material_id: null },
      { day: "2026-12-19", skill: "listening", minutes: 30, material_id: "aud1" },
      { day: "2026-12-20", skill: "reading", minutes: 30, material_id: "doc2" },
    ]);
  });

  it("uses the fixed skill order without mastery and runs out of materials gracefully", () => {
    const items = planWeek({ weekStart: WEEK, today: WEEK, minutesPerDay: 15, mastery: {}, materials: [] });
    expect(items.map((i) => i.skill)).toEqual(["listening", "speaking", "reading", "writing", "listening", "speaking", "reading"]);
    expect(items.every((i) => i.material_id === null && i.minutes === 15)).toBe(true);
  });
});

describe("isPlanItemDone", () => {
  it("counts the matching event on the same Vietnam day, or the material marked finished", () => {
    const item = { day: "2026-12-16", skill: "listening" as const, minutes: 20, material_id: "aud1" };
    expect(vnDate("2026-12-15T17:30:00Z")).toBe("2026-12-16");
    expect(isPlanItemDone(item, [{ event_type: "listening_done", created_at: "2026-12-15T17:30:00Z" }], new Set())).toBe(true);
    expect(isPlanItemDone(item, [{ event_type: "listening_done", created_at: "2026-12-15T16:30:00Z" }], new Set())).toBe(false);
    expect(isPlanItemDone(item, [{ event_type: "writing_done", created_at: "2026-12-16T03:00:00Z" }], new Set())).toBe(false);
    expect(isPlanItemDone(item, [], new Set(["aud1"]))).toBe(true);
  });

  it("M9-03: a reading day is done by a tutor question or a finished reading", () => {
    const item = { day: "2026-12-16", skill: "reading" as const, minutes: 20, material_id: null };
    const done = (event_type: string) => isPlanItemDone(item, [{ event_type, created_at: "2026-12-16T03:00:00Z" }], new Set());
    expect(["doc_question", "reading_done", "mewmew_question", "writing_done"].map(done)).toEqual([true, true, false, false]);
  });
});
