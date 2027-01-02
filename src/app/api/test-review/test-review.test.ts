import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";
import { reviewOpen } from "@/lib/tests/grading";

const STUDENT = "22222222-2222-4222-8222-222222222222";
const GROUP = "11111111-1111-4111-8111-111111111111";
const ATTEMPT = "33333333-3333-4333-8333-333333333333";
const row = (n: number, is_correct: boolean | null, extra = {}) => ({
  question_id: `q${n}`, order_index: n, question_type: "mcq", prompt: `Question ${n}`, options: ["goes", "went"], my_answer: "goes", is_correct, ...extra,
});
const item = (number: number, extra = {}) => ({ number, explanation: "The action is finished.", explanation_vi: "Câu kể việc đã qua.", topic: "Thì quá khứ đơn", source_ids: ["c1"], ...extra });

const state = { role: "student", locked: false, ai: true, reviewError: null as { code: string; message: string } | null, rows: [] as unknown[], chunks: true, charged: 0 };
const llm = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/llm/client", () => ({ completeJson: (...args: unknown[]) => llm(...args) }));
vi.mock("@/lib/llm/resolve", () => ({
  withLlm: (_g: unknown, student: string, run: (c: unknown) => unknown, noAi: () => unknown) => {
    expect(student).toBe(STUDENT);
    state.charged += 1;
    return state.ai ? run({}) : noAi();
  },
}));
const CHUNK = { id: "c1", material_id: "m1", chunk_index: 0, content: "Past simple: finished actions.", page: null, start_ms: null };
vi.mock("@/lib/rag/retriever", () => ({ retrieve: async () => (state.chunks ? [CHUNK] : []) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: STUDENT } }, error: null }) },
    from: (table: string) => {
      const one: Record<string, unknown> = {
        profiles: { role: state.role }, test_attempts: { tests: { group_id: GROUP } },
        groups: { id: GROUP, teacher_id: "t", language: "English" }, memberships: { group_id: GROUP },
      };
      const many: Record<string, unknown[]> = { material_chunks: [CHUNK], materials: [{ id: "m1", title: "Unit 1" }] };
      const c: Record<string, unknown> = { then: (resolve: (v: unknown) => void) => resolve({ data: many[table] ?? [], error: null }) };
      for (const name of ["select", "eq", "in"]) c[name] = () => c;
      for (const name of ["single", "maybeSingle"]) c[name] = async () => ({ data: one[table] ?? null, error: null });
      return c;
    },
    rpc: async (name: string) => (name === "active_test_lock" ? { data: state.locked, error: null }
      : { data: state.reviewError ? null : state.rows, error: state.reviewError }),
  }),
}));

const { POST } = await import("./route");
const post = (body: unknown = { attempt_id: ATTEMPT }) => POST(new Request("http://x/api/test-review", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  resetRateLimits();
  Object.assign(state, { role: "student", locked: false, ai: true, reviewError: null, rows: [row(1, true), row(2, false), row(3, null)], chunks: true, charged: 0 });
  llm.mockReset().mockResolvedValue({ items: [item(2)] });
});

describe("POST /api/test-review (M7-08)", () => {
  it("explains only the questions code graded wrong, with a topic to study and a citation", async () => {
    const res = await post();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ total_wrong: 1, no_ai: false, mistakes: [{ number: 2, topic: "Thì quá khứ đơn", citations: [{ title: "Unit 1", chunkIndex: 0 }] }] });
    expect(body.mistakes[0].explanation).toBe("The action is finished. [Nguồn: Unit 1 - Đoạn 0]");
    expect(body.mistakes[0].explanation_vi).toBe("Câu kể việc đã qua. [Nguồn: Unit 1 - Đoạn 0]");
    const sent = JSON.parse(llm.mock.calls[0]![2][1].content);
    expect(sent.mistakes.map((m: { number: number }) => m.number)).toEqual([2]);
    expect(sent.mistakes[0].avoid).not.toContain("goes");
    expect(sent.mistakes[0].avoid).toContain("went");
  });

  it("stays closed until the test is over and graded, with no LLM call", async () => {
    state.reviewError = { code: "42501", message: "denied" };
    const res = await post();
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "REVIEW_NOT_OPEN" });
    expect(state.charged).toBe(0);
  });

  it("is locked during another exam and closed to teachers", async () => {
    state.locked = true;
    expect((await post()).status).toBe(423);
    state.role = "teacher";
    expect((await post()).status).toBe(403);
    expect(state.charged).toBe(0);
  });

  it("drops an explanation that gives the answer away or cites a source the question did not have", async () => {
    for (const bad of [{ explanation: "Use went here." }, { explanation_vi: "Phải dùng went." }, { explanation_vi: "Xem [Nguồn: x]." }, { topic: "Dạng went" }, { explanation_vi: "The action is finished." }, { explanation: "Đáp án đúng là B." }, { source_ids: ["other"] }]) {
      resetRateLimits();
      llm.mockResolvedValue({ items: [item(2, bad)] }); // also on the second try
      expect((await (await post()).json()).mistakes, JSON.stringify(bad)).toMatchObject([{ number: 2, explanation: null }]);
    }
  });

  it("tries a dropped explanation once more, and keeps the good ones when that try fails", async () => {
    llm.mockResolvedValueOnce({ items: [item(2, { explanation_vi: "The action is finished." })] }).mockResolvedValueOnce({ items: [item(2)] });
    expect((await (await post()).json()).mistakes[0].explanation_vi).toContain("Câu kể việc đã qua.");
    expect(llm).toHaveBeenCalledTimes(2);
    state.rows = [row(1, false), row(2, false)];
    llm.mockResolvedValueOnce({ items: [item(1)] }).mockRejectedValueOnce(new Error("busy"));
    expect((await (await post()).json()).mistakes).toMatchObject([{ number: 1, topic: "Thì quá khứ đơn" }, { number: 2, explanation: null }]);
  });

  it("drops a leak in a language without spaces, even when the answer is one character", async () => {
    state.rows = [row(2, false, { options: ["了", "过"], my_answer: "过" })];
    llm.mockResolvedValueOnce({ items: [item(1, { explanation: "这里要用“了”。" })] });
    expect((await (await post()).json()).mistakes).toMatchObject([{ explanation: null }]);
    llm.mockResolvedValueOnce({ items: [item(1, { explanation: "动作已经完成了。" })] });
    expect((await (await post()).json()).mistakes[0].explanation).toContain("动作已经完成了。");
  });

  it("still lists the mistakes without AI, and makes no call when no material matches", async () => {
    state.ai = false;
    expect(await (await post()).json()).toMatchObject({ no_ai: true, mistakes: [{ number: 2, my_answer: "goes", explanation: null }] });
    state.chunks = false;
    state.charged = 0;
    expect(await (await post()).json()).toMatchObject({ no_ai: false, mistakes: [{ number: 2, explanation: null }] });
    expect(state.charged).toBe(0);
    expect(llm).not.toHaveBeenCalled();
  });

  it("counts graded questions and the best streak, skipping ungraded ones (M9-02a)", async () => {
    state.rows = [true, true, null, true, false, true, null].map((ok, i) => row(i + 1, ok));
    expect(await (await post()).json()).toMatchObject({ total_wrong: 1, total_graded: 5, best_streak: 3, mistakes: [{ question_id: "q5", number: 5 }] });
    state.rows = [row(1, null)];
    expect(await (await post()).json()).toMatchObject({ total_wrong: 0, total_graded: 0, best_streak: 0 });
  });

  it("explains at most 10 mistakes, 3 per call, and reports the full count", async () => {
    state.rows = Array.from({ length: 12 }, (_, i) => row(i + 1, false));
    llm.mockImplementation(async (_llm, _tier, messages) => ({ items: JSON.parse(messages[1].content).mistakes.map((m: { number: number }) => item(m.number)) }));
    const body = await (await post()).json();
    expect(body.total_wrong).toBe(12);
    expect(body.mistakes).toHaveLength(10);
    expect(llm).toHaveBeenCalledTimes(4);
  });
});

describe("reviewOpen", () => {
  it("needs a graded attempt and a past due date", () => {
    const now = "2026-12-18T10:00:00Z";
    expect(reviewOpen("graded", "2026-12-18T09:00:00Z", now)).toBe(true);
    expect(reviewOpen("graded", "2026-12-18T11:00:00Z", now)).toBe(false);
    expect(reviewOpen("submitted", "2026-12-18T09:00:00Z", now)).toBe(false);
    expect(reviewOpen("graded", null, now)).toBe(false);
  });
});
