import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../../api";

class MockHttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
const completeJsonMock = vi.fn();
const retrieveMock = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("../../api", () => ({
  HttpError: MockHttpError,
  checkDb: (error: { message: string } | null) => {
    if (error) throw new MockHttpError(500, error.message);
  },
}));
vi.mock("../../llm/client", () => ({ completeJson: (...args: unknown[]) => completeJsonMock(...args) }));
vi.mock("../../rag/retriever", () => ({ retrieve: (...args: unknown[]) => retrieveMock(...args) }));

const { getMyProgress, getTestReview, suggestPractice } = await import("./tools");
const { checkGroundedAnswer } = await import("./verify");
const { runTutorAgent } = await import("./loop");

const GROUP = "11111111-1111-4111-8111-111111111111";
const ME = "22222222-2222-4222-8222-222222222222";
const AIM = "77777777-7777-4777-8777-777777777777";
const ATTEMPT = "88888888-8888-4888-8888-888888888888";
const MATERIAL = "33333333-3333-4333-8333-333333333333";
const CHUNK = { id: "44444444-4444-4444-8444-444444444444", material_id: MATERIAL, chunk_index: 2,
  content: "Present perfect: have/has + past participle, used with since and for." };
const llm = { source: "trial" as const, baseUrl: "http://llm.test/v1", apiKey: "k", models: { smart: ["s"], fast: ["f"], vision: [] } };

const TABLES: Record<string, unknown> = {
  aims: [{ id: AIM, title: "Tuần 3", cadence: "weekly", target_tests: 0, target_listening: 3, target_writing: 1, target_speaking_mins: 10 }],
  skill_mastery: [{ skill: "writing", mastery_prob: 0.6 }, { skill: "listening", mastery_prob: 0.2 }],
  tests: [{ id: "t1", title: "Quiz thì" }],
  test_attempts: [{ id: ATTEMPT, test_id: "t1", submitted_at: "2026-12-10T08:00:00Z" }],
  material_chunks: [CHUNK],
  materials: [{ id: MATERIAL, title: "grammar-tenses.md" }],
};
const REVIEW = [
  { question_id: "q1", order_index: 1, question_type: "mcq", prompt: "She ___ here since 2020.", options: ["has lived", "lived", "lives"], my_answer: "lived", is_correct: false },
];

function makeCtx(opts: { reviewError?: boolean } = {}) {
  const calls: string[] = [];
  const chain = (table: string) => {
    const c: Record<string, unknown> = {};
    for (const name of ["select", "eq", "lte", "gte", "in", "order", "limit"]) c[name] = () => c;
    c.maybeSingle = async () => ({ data: { tests: { title: "Quiz thì" } }, error: null });
    c.then = (resolve: (v: unknown) => void) => resolve({ data: TABLES[table] ?? [], error: null });
    return c;
  };
  const db = {
    from: (table: string) => {
      calls.push(table);
      if (table === "escalations") {
        return { select: () => { const q = { eq: () => q, order: () => q, limit: async () => ({ data: [], error: null }) }; return q; },
          insert: () => ({ select: () => ({ single: async () => ({ data: { id: "esc" }, error: null }) }) }) };
      }
      return chain(table);
    },
    rpc: async (name: string) => {
      calls.push(`rpc:${name}`);
      if (name === "group_aim_progress") {
        return { data: [
          { aim_id: AIM, student_id: ME, tests: 0, listening: 1, writing: 1, speaking_mins: 4, percent: 50,
            period_start: "2026-12-14", period_end: "2026-12-20", periods_done: 1, periods_elapsed: 2, periods_total: 4, streak: 0 },
        ], error: null };
      }
      return opts.reviewError ? { data: null, error: { message: "permission denied" } } : { data: REVIEW, error: null };
    },
  };
  return { ctx: { db, user: { id: ME }, role: "student" } as unknown as Session, calls };
}

beforeEach(() => {
  completeJsonMock.mockReset();
  retrieveMock.mockReset();
});

describe("student data tools (C-25)", () => {
  it("get_my_progress reports what is missing this period, the weakest skill and reviewable attempts", async () => {
    const progress = await getMyProgress(makeCtx().ctx, GROUP);
    expect(progress.source_id).toBe("data:progress");
    expect(progress.aims).toEqual([expect.objectContaining({ title: "Tuần 3", percent: 50, missing: { listening: 2, speaking_mins: 6 } })]);
    expect(progress.weakest_skill).toBe("listening");
    expect(progress.suggested_practice).toEqual({ mode: "listening", level: "starting", topic: "Tuần 3", reason_code: "weakest" });
    expect(progress.graded_attempts).toEqual([{ id: ATTEMPT, test_title: "Quiz thì", submitted_at: "2026-12-10T08:00:00Z" }]);
  });

  it("get_test_review returns the attempt items, or not_available when the RPC refuses", async () => {
    expect(await getTestReview(makeCtx().ctx, ATTEMPT)).toMatchObject({ source_id: `data:attempt:${ATTEMPT}`, test_title: "Quiz thì", items: REVIEW });
    expect(await getTestReview(makeCtx({ reviewError: true }).ctx, ATTEMPT)).toEqual({ tool: "get_test_review", attempt_id: ATTEMPT, error: "not_available" });
  });

  it("AC5: suggest_practice builds an encoded href and touches no table", () => {
    const card = suggestPractice(GROUP, "listening", "Du lịch & khách sạn");
    expect(card).toEqual({ kind: "practice", mode: "listening", topic: "Du lịch & khách sạn",
      href: `/student/practice?group=${GROUP}&mode=listening&topic=Du+l%E1%BB%8Bch+%26+kh%C3%A1ch+s%E1%BA%A1n` });
  });
});

describe("checkGroundedAnswer with student data", () => {
  const part = (text: string, ids: string[]) => [{ text, source_ids: ids }];

  it("rejects data ids no tool returned this turn", async () => {
    expect(await checkGroundedAnswer(makeCtx().ctx, GROUP, part("Bạn còn thiếu 2 bài nghe.", ["data:progress"]), [CHUNK]))
      .toEqual({ ok: false, reason: "unknown_source" });
  });

  it("labels observed data as 'Dữ liệu của bạn'", async () => {
    const result = await checkGroundedAnswer(makeCtx().ctx, GROUP, part("Bạn còn thiếu 2 bài nghe.", ["data:progress"]), [CHUNK],
      { ids: new Set(["data:progress"]) });
    expect(result).toEqual({ ok: true, answer: "Bạn còn thiếu 2 bài nghe. [Dữ liệu của bạn]", citations: [{ title: "Dữ liệu của bạn", chunkIndex: -1 }] });
  });

  it("explaining a graded attempt needs a material chunk", async () => {
    const data = { ids: new Set([`data:attempt:${ATTEMPT}`]), review: REVIEW };
    expect(await checkGroundedAnswer(makeCtx().ctx, GROUP, part("Câu 1 bạn chọn lived.", [`data:attempt:${ATTEMPT}`]), [CHUNK], data))
      .toEqual({ ok: false, reason: "no_material" });
    const ok = await checkGroundedAnswer(makeCtx().ctx, GROUP,
      part("Có since nên cần thì hiện tại hoàn thành.", [`data:attempt:${ATTEMPT}`, CHUNK.id]), [CHUNK], data);
    expect(ok).toMatchObject({ ok: true, citations: [{ title: "Dữ liệu của bạn", chunkIndex: -1 }, { title: "grammar-tenses.md", chunkIndex: 2 }] });
  });

  it("audit: naming a hidden option of a wrong item leaks even without 'đáp án đúng là'", async () => {
    const data = { ids: new Set([`data:attempt:${ATTEMPT}`]), review: REVIEW };
    const leak = part("Đúng rồi, câu này phải là has lived.", [`data:attempt:${ATTEMPT}`, CHUNK.id]);
    expect(await checkGroundedAnswer(makeCtx().ctx, GROUP, leak, [CHUNK], data)).toEqual({ ok: false, reason: "answer_leak" });
  });

  it("AC4: 'đáp án đúng là' plus another option of a wrong item is a leak", async () => {
    const data = { ids: new Set([`data:attempt:${ATTEMPT}`]), review: REVIEW };
    const leak = part("Đáp án đúng là has lived vì có since.", [`data:attempt:${ATTEMPT}`, CHUNK.id]);
    expect(await checkGroundedAnswer(makeCtx().ctx, GROUP, leak, [CHUNK], data)).toEqual({ ok: false, reason: "answer_leak" });
  });
});

describe("agent loop with student tools", () => {
  it("AC3: 'tuần này mình còn thiếu gì' → get_my_progress → answer citing data:progress, with a progress card", async () => {
    retrieveMock.mockResolvedValue([]);
    completeJsonMock
      .mockResolvedValueOnce({ action: "get_my_progress" })
      .mockResolvedValueOnce({ action: "answer", parts: [{ text: "Tuần này bạn còn 2 bài nghe và 6 phút nói.", source_ids: ["data:progress"] }] });
    const result = await runTutorAgent(makeCtx().ctx, llm,
      { group_id: GROUP, question: "Tuần này mình còn thiếu gì?", intent: { intent: "in_scope_no_source", reason: "" } });
    expect(result.type).toBe("answer");
    expect(result.citations).toEqual([{ title: "Dữ liệu của bạn", chunkIndex: -1 }]);
    expect(result.cards).toEqual([{ kind: "progress", aims: [expect.objectContaining({ title: "Tuần 3" })] }]);
    expect(result.trace.map((step) => step.action)).toEqual(["search", "tool", "answer"]);
  });

  it("AC4: a leaked key is repaired once, then escalated", async () => {
    retrieveMock.mockResolvedValue([CHUNK]);
    const leak = { action: "answer", parts: [{ text: "Đáp án đúng là has lived.", source_ids: [`data:attempt:${ATTEMPT}`, CHUNK.id] }] };
    completeJsonMock
      .mockResolvedValueOnce({ action: "get_test_review", attempt_id: ATTEMPT })
      .mockResolvedValueOnce(leak)
      .mockResolvedValueOnce(leak);
    const result = await runTutorAgent(makeCtx().ctx, llm,
      { group_id: GROUP, question: "Vì sao câu 1 mình sai?", intent: { intent: "in_materials", reason: "" } },
      { maxLlmCalls: 3 });
    expect(result.type).toBe("escalated");
    expect(result.trace.map((step) => step.action)).toEqual(["search", "tool", "answer", "repair", "escalate"]);
    expect(result.answer).not.toMatch(/has lived/);
  });

  it("audit: a search query naming a hidden option is not echoed in the trace", async () => {
    retrieveMock.mockResolvedValue([CHUNK]);
    completeJsonMock
      .mockResolvedValueOnce({ action: "get_test_review", attempt_id: ATTEMPT })
      .mockResolvedValueOnce({ action: "search", query: "has lived since" })
      .mockResolvedValueOnce({ action: "escalate", reason: "x" });
    const result = await runTutorAgent(makeCtx().ctx, llm,
      { group_id: GROUP, question: "Vì sao câu 1 mình sai?", intent: { intent: "in_materials", reason: "" } },
      { maxLlmCalls: 3 });
    expect(result.trace.filter((step) => step.action === "search").map((step) => step.detail)).toEqual(["Vì sao câu 1 mình sai?", "…"]);
  });

  it("suggest_practice ends the turn with a card and no extra LLM call", async () => {
    retrieveMock.mockResolvedValue([]);
    completeJsonMock.mockResolvedValueOnce({ action: "suggest_practice", mode: "listening", topic: "travel" });
    const { ctx, calls } = makeCtx();
    const result = await runTutorAgent(ctx, llm, { group_id: GROUP, question: "Cho mình bài luyện nghe", intent: { intent: "practice_request", reason: "" } });
    expect(result).toMatchObject({ type: "answer", cards: [{ kind: "practice", mode: "listening" }] });
    expect(completeJsonMock).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([]);
  });
});
