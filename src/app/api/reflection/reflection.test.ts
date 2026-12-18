import { beforeEach, describe, expect, it, vi } from "vitest";
import { vi as copy } from "@/lib/i18n/vi";

const STUDENT = "33333333-3333-4333-8333-333333333333";
const GROUP = "44444444-4444-4444-8444-444444444444";
const WEEK = "2026-12-14";
const state = {
  user: STUDENT as string | null,
  locked: false,
  ai: true,
  reflected: false,
  writes: [] as { table: string; values: unknown; options?: unknown }[],
};
const reflectMock = vi.fn();
const factsMock = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: () => {} }));
vi.mock("@/lib/learning-data", () => ({ mondayInVietnam: () => WEEK }));
vi.mock("@/lib/llm/resolve", () => ({
  withLlm: (_g: unknown, _s: unknown, run: (llm: object) => unknown, noAi: () => unknown) => (state.ai ? run({}) : noAi()),
}));
vi.mock("@/lib/ai/reflector", async (original) => ({
  ...(await original<typeof import("@/lib/ai/reflector")>()),
  reflect: (...args: unknown[]) => reflectMock(...args),
  reflectionFacts: (...args: unknown[]) => factsMock(...args),
}));

function chain(table: string) {
  const c: Record<string, unknown> = {};
  for (const name of ["select", "eq"]) c[name] = () => c;
  c.single = async () => ({ data: { role: "student" }, error: null });
  c.maybeSingle = async () => ({
    data: table === "groups" ? { id: GROUP, teacher_id: "t", language: "English" }
      : table === "weekly_reflections" ? (state.reflected ? { next_week_action: "Đã có" } : null) : { group_id: GROUP },
    error: null,
  });
  c.upsert = async (values: unknown, options: unknown) => {
    state.writes.push({ table, values, options });
    return { error: null };
  };
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user ? { id: state.user } : null }, error: state.user ? null : { message: "no session" } }) },
    from: chain,
    rpc: async (name: string) => ({ data: name === "active_test_lock" ? state.locked : null, error: null }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      insert: async (values: unknown) => {
        state.writes.push({ table, values });
        return { error: null };
      },
    }),
  }),
}));

const { POST } = await import("./route");
const post = (body: unknown) => POST(new Request("http://x/api/reflection", { method: "POST", body: JSON.stringify(body) }));
const C = copy.reflection.chat;
const opening = { role: "assistant", content: C.questions[0] };

beforeEach(() => {
  state.user = STUDENT;
  state.locked = false;
  state.ai = true;
  state.reflected = false;
  state.writes = [];
  reflectMock.mockReset();
  factsMock.mockReset().mockResolvedValue({ week_start: WEEK, aims: [], weakest_skill: null, practice: [], tests: [] });
});

describe("POST /api/reflection (P1-02)", () => {
  it("401 without a session, 423 during a test, 400 on too much history: no LLM call, no write", async () => {
    state.user = null;
    expect((await post({ group_id: GROUP, message: "hi" })).status).toBe(401);
    state.user = STUDENT;
    state.locked = true;
    expect((await post({ group_id: GROUP, message: "hi" })).status).toBe(423);
    state.locked = false;
    expect((await post({ group_id: GROUP, message: "hi", history: Array(11).fill(opening) })).status).toBe(400);
    expect(reflectMock).not.toHaveBeenCalled();
    expect(state.writes).toEqual([]);
  });

  it("a turn that is not done returns the reply and writes nothing", async () => {
    reflectMock.mockResolvedValue({ reply: "Điều gì còn khó?", done: false, noAi: false });
    const res = await post({ group_id: GROUP, history: [opening], message: "Nghe tốt hơn" });
    expect(await res.json()).toEqual({ reply: "Điều gì còn khó?", done: false, no_ai: false });
    expect(factsMock).toHaveBeenCalledWith(expect.anything(), GROUP, WEEK);
    expect(reflectMock.mock.calls[0][0].deadlineAt).toBeGreaterThan(Date.now());
    expect(reflectMock.mock.calls[0].slice(2)).toEqual([[opening], "Nghe tốt hơn"]);
    expect(state.writes).toEqual([]);
  });

  it("done: upserts this week's reflection without empty fields or plan_goals and logs reflection_done", async () => {
    reflectMock.mockResolvedValue({ reply: "Cảm ơn bạn.", done: true, noAi: false, strengths: "Nghe đều", weaknesses: "", next_week_action: "Nghe mỗi tối" });
    const body = await (await post({ group_id: GROUP, history: [opening], message: "Xong" })).json();
    expect(body).toEqual({ reply: "Cảm ơn bạn.", done: true, no_ai: false, strengths: "Nghe đều", next_week_action: "Nghe mỗi tối" });
    expect(state.writes).toEqual([
      {
        table: "weekly_reflections",
        values: { group_id: GROUP, student_id: STUDENT, week_start: WEEK, strengths: "Nghe đều", next_week_action: "Nghe mỗi tối" },
        options: { onConflict: "group_id,student_id,week_start" },
      },
      {
        table: "activity_events",
        values: { group_id: GROUP, student_id: STUDENT, event_type: "reflection_done", numeric_value: 1, metadata: { week_start: WEEK, turns: 1, no_ai: false } },
      },
    ]);
  });

  it("finishing again in the same week updates the row but logs no second reflection_done", async () => {
    state.reflected = true;
    reflectMock.mockResolvedValue({ reply: "Cảm ơn bạn.", done: true, noAi: false, next_week_action: "Nghe mỗi tối" });
    await post({ group_id: GROUP, history: [opening], message: "Xong" });
    expect(state.writes.map((w) => w.table)).toEqual(["weekly_reflections"]);
  });

  it("no-AI mode asks the fixed questions and saves on the third answer", async () => {
    state.ai = false;
    const first = await (await post({ group_id: GROUP, history: [opening], message: "Nghe tốt hơn" })).json();
    expect(first).toEqual({ reply: C.questions[1], done: false, no_ai: true });
    const history = [opening, { role: "user", content: "Nghe tốt hơn" }, { role: "assistant", content: C.questions[1] },
      { role: "user", content: "Hay quên thì" }, { role: "assistant", content: C.questions[2] }];
    const last = await (await post({ group_id: GROUP, history, message: "Mỗi tối nghe một đoạn" })).json();
    expect(last).toMatchObject({ done: true, no_ai: true, strengths: "Nghe tốt hơn", weaknesses: "Hay quên thì", next_week_action: "Mỗi tối nghe một đoạn" });
    expect(state.writes.map((w) => w.table)).toEqual(["weekly_reflections", "activity_events"]);
    expect(reflectMock).not.toHaveBeenCalled();
    expect(factsMock).not.toHaveBeenCalled();
  });
});
