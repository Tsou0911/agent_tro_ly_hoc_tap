import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WeeklyFacts } from "../progress/weekly-report";

const completeJsonMock = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("../llm/client", () => ({ completeJson: (...args: unknown[]) => completeJsonMock(...args) }));

const { groundedSentences, numbersIn, weeklyCommentary } = await import("./weekly-report");

const facts: WeeklyFacts = {
  week_start: "2026-12-14", week_end: "2026-12-20", students: 10, active_students: 8, inactive_students: 2, aims: 1,
  aim_status: { done: 3, on_track: 4, at_risk: 2, late: 1 }, tests_graded: 6, avg_test_score: 72.5,
  practice: { listening: 12, speaking: 5, writing: 0, image: 0, reading: 0 }, escalations_opened: 4, escalations_answered: 3,
  weakest_skill: "writing",
};
const llm = { source: "trial" as const, baseUrl: "http://llm.test/v1", apiKey: "k", models: { smart: ["s"], fast: ["f"], vision: [] } };

describe("numbersIn", () => {
  it("reads integers, percents, fractions and both decimal marks", () => {
    expect(numbersIn("80% lớp, 3/10 bài, điểm 7,5 và 7.5")).toEqual([80, 3, 10, 7.5, 7.5]);
    expect(numbersIn("không có con số")).toEqual([]);
  });
});

describe("groundedSentences", () => {
  it("keeps sentences whose numbers all appear in the facts and drops the rest", () => {
    const kept = groundedSentences([
      "8/10 sinh viên đã hoạt động.",
      "Tuần 14/12 có 8 sinh viên hoạt động.",
      "Điểm trung bình đạt 72,5.",
      "80% sinh viên đã hoạt động.",
      "Điểm trung bình khoảng 73.",
      "Kỹ năng viết cần được chú ý thêm.",
    ], facts);
    // 14 only appears inside the week_start date string, which is not a fact the LLM may state.
    expect(kept).toEqual(["8/10 sinh viên đã hoạt động.", "Điểm trung bình đạt 72,5.", "Kỹ năng viết cần được chú ý thêm."]);
  });
});

describe("weeklyCommentary", () => {
  beforeEach(() => completeJsonMock.mockReset());

  it("sends only the facts to the LLM and filters invented numbers", async () => {
    completeJsonMock.mockResolvedValue({ sentences: ["4 câu hỏi mới, 3 đã được trả lời.", "Tỷ lệ hoạt động là 80%."] });
    await expect(weeklyCommentary(llm, facts)).resolves.toEqual(["4 câu hỏi mới, 3 đã được trả lời."]);
    const [config, tier, messages, schema] = completeJsonMock.mock.calls[0];
    expect(config).toBe(llm);
    expect(tier).toBe("SMART");
    expect(JSON.parse(messages[1].content)).toEqual(facts);
    // zod schema handed to completeJson (which retries once on a parse failure).
    expect(schema.safeParse({ sentences: [] }).success).toBe(false);
    expect(schema.safeParse({ sentences: ["a", "b", "c", "d", "e", "f"] }).success).toBe(false);
    expect(schema.safeParse({ sentences: ["Một câu."] }).success).toBe(true);
  });
});
