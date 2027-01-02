import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../api";
import { vi as copy } from "../i18n/vi";
import { reflectorStep } from "../llm/schemas";

class MockHttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
const completeJsonMock = vi.fn();
const progressMock = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("../api", () => ({
  HttpError: MockHttpError,
  checkDb: (error: { message: string } | null) => {
    if (error) throw new MockHttpError(500, error.message);
  },
}));
vi.mock("../llm/client", () => ({ completeJson: (...args: unknown[]) => completeJsonMock(...args) }));
vi.mock("./tutor/tools", () => ({ getMyProgress: (...args: unknown[]) => progressMock(...args) }));

const { dropUnknownNumbers, noAiReflect, reflect, reflectionFacts, MAX_USER_TURNS } = await import("./reflector");

const C = copy.reflection.chat;
const llm = { source: "trial" as const, baseUrl: "http://llm.test/v1", apiKey: "k", models: { smart: ["s"], fast: ["f"], vision: [] } };
const facts = {
  week_start: "2026-12-14",
  aims: [{ title: "Nghe mỗi ngày", percent: 67, missing: { listening: 1.5 } }],
  weakest_skill: "Nghe hiểu",
  practice: [{ skill: "Nghe hiểu", sessions: 3, minutes: 25 }],
  tests: [{ title: "Quiz thì", wrong: 4, questions: 10 }],
};
const opening = { role: "assistant" as const, content: C.questions[0] };

beforeEach(() => {
  completeJsonMock.mockReset();
  progressMock.mockReset();
});

describe("dropUnknownNumbers (rule 6)", () => {
  it("keeps sentences whose numbers are all in the facts and drops the others", () => {
    const text = "Bạn đạt 67% mục tiêu. Bạn đã luyện 30 phút! Còn 1,5 bài nghe nữa.\nTuần tới thử 2 bài viết nhé?";
    expect(dropUnknownNumbers(text, facts)).toBe("Bạn đạt 67% mục tiêu. Còn 1,5 bài nghe nữa.");
  });

  it("does not accept digits that only appear in strings (week_start date, titles)", () => {
    expect(dropUnknownNumbers("Bạn đã luyện 14 phút. Bạn sai 4 câu.", facts)).toBe("Bạn sai 4 câu.");
  });

  it("leaves text without numbers untouched", () => {
    expect(dropUnknownNumbers("Bạn thấy điều gì khó nhất?", facts)).toBe("Bạn thấy điều gì khó nhất?");
  });
});

describe("noAiReflect (C-17)", () => {
  it("asks the fixed questions in order and saves the three answers on the third", () => {
    expect(noAiReflect([opening], "Nghe tốt hơn")).toEqual({ reply: C.questions[1], done: false, noAi: true });
    const history = [opening, { role: "user" as const, content: "Nghe tốt hơn" }, { role: "assistant" as const, content: C.questions[1] }];
    expect(noAiReflect(history, "Hay quên thì quá khứ")).toEqual({ reply: C.questions[2], done: false, noAi: true });
    const full = [...history, { role: "user" as const, content: "Hay quên thì quá khứ" }, { role: "assistant" as const, content: C.questions[2] }];
    expect(noAiReflect(full, "Mỗi tối nghe một đoạn")).toEqual({
      reply: C.done, done: true, noAi: true,
      strengths: "Nghe tốt hơn", weaknesses: "Hay quên thì quá khứ", next_week_action: "Mỗi tối nghe một đoạn",
    });
  });
});

describe("reflect (fake LLM)", () => {
  it("sends facts, history and message as JSON data and filters invented numbers", async () => {
    completeJsonMock.mockResolvedValue({ reply: "Bạn đã luyện 3 buổi nghe. Chắc bạn học 20 giờ. Điều gì còn khó?", done: false });
    const result = await reflect(llm, facts, [opening], "Mình nghe tốt hơn");
    expect(result).toEqual({ reply: "Bạn đã luyện 3 buổi nghe. Điều gì còn khó?", done: false, noAi: false });
    const [, tier, messages, schema] = completeJsonMock.mock.calls[0];
    expect(tier).toBe("FAST");
    expect(schema).toBe(reflectorStep);
    expect(JSON.parse(messages[1].content)).toEqual({ facts, history: [opening], message: "Mình nghe tốt hơn", final: false });
  });

  it("on the last allowed turn the schema demands done with a next_week_action, so the retry fixes a model that ignores final", async () => {
    completeJsonMock.mockResolvedValue({ reply: "Cảm ơn.", done: true, strengths: "Nghe đều", weaknesses: "Thì quá khứ", next_week_action: "Nghe mỗi tối" });
    const history = Array.from({ length: MAX_USER_TURNS - 1 }, () => [
      { role: "assistant" as const, content: "Hỏi" }, { role: "user" as const, content: "Đáp" },
    ]).flat();
    const result = await reflect(llm, facts, history, "Hết rồi");
    const [, , messages, schema] = completeJsonMock.mock.calls[0];
    expect(JSON.parse(messages[1].content).final).toBe(true);
    expect(schema.safeParse({ reply: "Kể thêm nhé?", done: false }).success).toBe(false);
    expect(result).toMatchObject({ done: true, next_week_action: "Nghe mỗi tối" });
  });

  it("keeps numbers the student wrote in the saved plan", async () => {
    completeJsonMock.mockResolvedValue({ reply: "Cảm ơn.", done: true, next_week_action: "Luyện nghe 15 phút mỗi tối." });
    const result = await reflect(llm, facts, [opening], "Tuần tới em luyện nghe 15 phút mỗi tối");
    expect(result.next_week_action).toBe("Luyện nghe 15 phút mỗi tối.");
  });

  it("falls back to fixed copy when every sentence is dropped", async () => {
    completeJsonMock.mockResolvedValue({
      reply: "Bạn tiến bộ 99%.", done: true, strengths: "Nghe đều 3 buổi.", weaknesses: "Sai 4 câu.", next_week_action: "Luyện 45 phút mỗi ngày.",
    });
    expect(await reflect(llm, facts, [opening], "Xong")).toEqual({
      reply: C.done, done: true, noAi: false, strengths: "Nghe đều 3 buổi.", weaknesses: "Sai 4 câu.",
      next_week_action: "Xong", // the student's own words: an empty plan would not be saved at all
    });
  });

  it("schema: done requires next_week_action", () => {
    expect(reflectorStep.safeParse({ reply: "Cảm ơn", done: true, strengths: "x" }).success).toBe(false);
    expect(reflectorStep.safeParse({ reply: "Cảm ơn", done: true, next_week_action: "Nghe mỗi tối" }).success).toBe(true);
    expect(reflectorStep.safeParse({ reply: "Điều gì khó?", done: false }).success).toBe(true);
  });
});

describe("reflectionFacts", () => {
  it("computes this week's aims, practice per skill and test mistakes from the student's own data", async () => {
    progressMock.mockResolvedValue({
      aims: [
        { title: "Nghe mỗi ngày", percent: 66.67, missing: { listening: 1.5 }, period_start: "2026-12-16", period_end: "2026-12-16" },
        { title: "Đã xong từ tháng 9", percent: 20, missing: { listening: 8 }, period_start: "2026-09-01", period_end: "2026-09-30" },
        { title: "Tháng sau", percent: 0, missing: { listening: 8 }, period_start: "2027-01-01", period_end: "2027-01-31" },
      ],
      weakest_skill: "listening",
      graded_attempts: [
        { id: "a-this-week", test_title: "Quiz thì", submitted_at: "2026-12-15T03:00:00Z" },
        { id: "a-last-week", test_title: "Quiz cũ", submitted_at: "2026-12-13T16:59:00Z" },
      ],
    });
    const filters: unknown[][] = [];
    const rpc = vi.fn(async () => ({
      data: [{ is_correct: false }, { is_correct: true }, { is_correct: false }, { is_correct: null }], error: null,
    }));
    const practiceQuery = {
      select: () => practiceQuery,
      eq: (...args: unknown[]) => (filters.push(args), practiceQuery),
      gte: async (...args: unknown[]) => (filters.push(args), {
        data: [
          { mode: "listening", duration_seconds: 600 }, { mode: "listening", duration_seconds: 330 },
          { mode: "image", duration_seconds: 120 },
        ],
        error: null,
      }),
    };
    const ctx = { user: { id: "me" }, db: { from: () => practiceQuery, rpc } } as unknown as Session;

    expect(await reflectionFacts(ctx, "g1", "2026-12-14")).toEqual({
      week_start: "2026-12-14",
      aims: [{ title: "Nghe mỗi ngày", percent: 67, missing: { listening: 1.5 } }],
      weakest_skill: copy.mastery.skills.listening,
      practice: [
        { skill: copy.mastery.skills.listening, sessions: 2, minutes: 16 },
        { skill: copy.mastery.skills.grammar_vocab, sessions: 1, minutes: 2 },
      ],
      tests: [{ title: "Quiz thì", wrong: 2, questions: 4 }],
    });
    expect(filters).toEqual([["group_id", "g1"], ["student_id", "me"], ["created_at", "2026-12-14T00:00:00+07:00"]]);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("my_test_review", { p_attempt_id: "a-this-week" });
  });
});
