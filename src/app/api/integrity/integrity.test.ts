import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";

const TEACHER = "11111111-1111-4111-8111-111111111111";
const GROUP = "44444444-4444-4444-8444-444444444444";
const SESSION = "66666666-6666-4666-8666-666666666666";
const completeJson = vi.fn();
const withLlm = vi.fn();
const state = {
  role: "teacher", owner: TEACHER,
  report: null as Record<string, unknown> | null,
  updates: [] as { table: string; values: Record<string, unknown>; where: Record<string, unknown> }[],
  rpc: [] as unknown[], rpcResult: { data: "active", error: null } as { data: unknown; error: { code: string; message: string } | null },
};
vi.mock("server-only", () => ({}));
vi.mock("@/lib/llm/client", () => ({ completeJson }));
vi.mock("@/lib/llm/resolve", () => ({ withLlm }));
const one = (data: unknown) => {
  const chain: object = new Proxy({}, {
    get: (_, prop) => prop === "then" ? (resolve: (v: unknown) => void) => resolve({ data, error: null }) : () => chain,
  });
  return chain;
};
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) },
    from: (table: string) => one({
      profiles: { role: state.role }, exam_sessions: { test_id: "t" }, tests: { group_id: GROUP },
      groups: { id: GROUP, teacher_id: state.owner, language: "English" }, integrity_reports: state.report,
    }[table]),
    rpc: async (name: string, args: unknown) => { state.rpc.push([name, args]); return state.rpcResult; },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => {
        const call = { table, values, where: {} as Record<string, unknown> };
        state.updates.push(call);
        const chain = {
          eq: (key: string, value: unknown) => { call.where[key] = value; return chain; },
          then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
        };
        return chain;
      },
    }),
  }),
}));
const { PATCH, POST } = await import("./route");
const call = async (handler: typeof POST, body: unknown) => {
  const res = await handler(new Request("http://x/api/integrity", { method: "POST", body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  resetRateLimits();
  vi.clearAllMocks();
  withLlm.mockImplementation((_group, _student, run) => run({}));
  Object.assign(state, {
    role: "teacher", owner: TEACHER, updates: [], rpc: [], rpcResult: { data: "active", error: null },
    report: {
      session_id: SESSION, score: 24, level: "low", insufficient: [], explanation: null, computed_at: "2026-12-18T03:00:00Z",
      signals: [{ code: "FOCUS_LOSS", count: 6, points: 24, evidence: { at: ["2026-12-18T02:05:00Z"] } }],
    },
  });
});

describe("/api/integrity (M8-05, M8-10)", () => {
  const decision = { session_id: SESSION, decision: "warned", note: " Nhắc em " };

  it("serves only the teacher of the session's group", async () => {
    state.role = "student";
    expect((await call(PATCH, decision)).status).toBe(403);
    expect((await call(POST, { session_id: SESSION })).status).toBe(403);
    expect((await call(PATCH, { session_id: SESSION, resume: true })).status).toBe(403);
    state.role = "teacher";
    state.owner = "someone-else";
    expect((await call(PATCH, decision)).status).toBe(403);
    expect((await call(POST, { session_id: SESSION })).status).toBe(403);
    expect(state.updates).toEqual([]);
    expect(state.rpc).toEqual([]);
    expect(completeJson).not.toHaveBeenCalled();
  });

  it("records the decision with who and when, and nothing else", async () => {
    expect((await call(PATCH, decision)).status).toBe(200);
    expect(state.updates).toEqual([{
      table: "integrity_reports", where: { session_id: SESSION },
      values: { teacher_decision: "warned", teacher_note: "Nhắc em", decided_at: expect.any(String), decided_by: TEACHER },
    }]);
    expect((await call(PATCH, { ...decision, decision: "guilty" })).status).toBe(400);
    expect((await call(PATCH, { ...decision, score: 0 })).status).toBe(400);
    state.report = null;
    expect((await call(PATCH, decision)).status).toBe(404);
  });

  it("reopens through resume_exam as the teacher, and passes its refusal on", async () => {
    expect(await call(PATCH, { session_id: SESSION, resume: true })).toEqual({ status: 200, body: { status: "active" } });
    expect(state.rpc).toEqual([["resume_exam", { p_session_id: SESSION }]]);
    state.rpcResult = { data: null, error: { code: "42501", message: "x" } };
    expect((await call(PATCH, { session_id: SESSION, resume: true })).status).toBe(403);
  });

  it("stores an explanation without invented numbers, then reuses it", async () => {
    completeJson.mockResolvedValue({ sentences: ["Học viên rời trang 6 lần.", "Khả năng gian lận là 90%."] });
    expect(await call(POST, { session_id: SESSION })).toEqual({ status: 200, body: { explanation: "Học viên rời trang 6 lần." } });
    expect(JSON.stringify(completeJson.mock.calls[0])).not.toContain("2026-12-18T02:05");
    expect(state.updates).toEqual([{
      table: "integrity_reports", values: { explanation: "Học viên rời trang 6 lần." },
      where: { session_id: SESSION, computed_at: "2026-12-18T03:00:00Z" },
    }]);
    state.report = { ...state.report, explanation: "Đã có" };
    expect((await call(POST, { session_id: SESSION })).body).toEqual({ explanation: "Đã có" });
    expect(completeJson).toHaveBeenCalledTimes(1);
  });

  it("answers 502 when every sentence was dropped and 422 without AI", async () => {
    completeJson.mockResolvedValue({ sentences: ["Khả năng gian lận là 90%."] });
    expect((await call(POST, { session_id: SESSION })).status).toBe(502);
    withLlm.mockImplementation((_group, _student, _run, noAi) => noAi());
    expect(await call(POST, { session_id: SESSION })).toMatchObject({ status: 422, body: { code: "NO_AI" } });
    expect(state.updates).toEqual([]);
  });
});
