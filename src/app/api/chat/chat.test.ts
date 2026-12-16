import { beforeEach, describe, expect, it, vi } from "vitest";

const STUDENT = "33333333-3333-4333-8333-333333333333";
const GROUP = "44444444-4444-4444-8444-444444444444";
const state = {
  user: STUDENT as string | null,
  locked: false,
  rows: [] as { role: string; content: string; response_type: string | null }[],
  inserts: [] as { table: string; values: unknown; options?: { defaultToNull?: boolean } }[],
};
const tutorMock = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/i18n/vi", () => import("../../../lib/i18n/vi"));
vi.mock("@/lib/api", () => import("../../../lib/api"));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: () => {} }));
vi.mock("@/lib/ai/tutor/history", () => import("../../../lib/ai/tutor/history"));
vi.mock("@/lib/ai/tutor/orchestrator", () => ({ tutor: (...args: unknown[]) => tutorMock(...args) }));
vi.mock("@/lib/ai/tutor/no-ai", () => ({ noAiTutor: vi.fn() }));
vi.mock("@/lib/llm/resolve", () => ({ withLlm: (_g: unknown, _s: unknown, run: (llm: unknown) => unknown) => run({}) }));

// Chainable fake: filters return the chain, awaiting it yields `rows` (newest first, like the real order).
function chain(rows: unknown) {
  const c: Record<string, unknown> = {};
  for (const name of ["select", "eq", "order", "limit"]) c[name] = () => c;
  c.maybeSingle = async () => ({ data: { id: GROUP, teacher_id: "t", language: "English" }, error: null });
  c.single = async () => ({ data: { role: "student" }, error: null });
  c.then = (resolve: (v: unknown) => void) => resolve({ data: rows, error: null });
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user ? { id: state.user } : null }, error: state.user ? null : { message: "no session" } }) },
    from: (table: string) => chain(table === "tutor_messages" ? [...state.rows].reverse() : []),
    rpc: async (name: string) => ({ data: name === "active_test_lock" ? state.locked : null, error: null }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      insert: async (values: unknown, options?: { defaultToNull?: boolean }) => {
        state.inserts.push({ table, values, options });
        return { error: null };
      },
    }),
  }),
}));

const { GET, POST } = await import("./route");
const post = (body: unknown) => POST(new Request("http://x/api/chat", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  state.user = STUDENT;
  state.locked = false;
  state.rows = [];
  state.inserts = [];
  tutorMock.mockReset();
});

describe("/api/chat history (C-24)", () => {
  it("AC5: POST without a session is 401 and writes nothing", async () => {
    state.user = null;
    expect((await post({ group_id: GROUP, question: "hi" })).status).toBe(401);
    expect(state.inserts).toEqual([]);
    expect(tutorMock).not.toHaveBeenCalled();
  });

  it("passes server history to the tutor and stores the user and assistant turns", async () => {
    state.rows = [
      { role: "user", content: "Present perfect là gì?", response_type: null },
      { role: "assistant", content: "have + V3", response_type: "answer" },
    ];
    tutorMock.mockResolvedValue({ type: "answer", answer: "Ví dụ: since 2020", citations: [{ title: "g.md", chunkIndex: 2 }] });
    const res = await post({ group_id: GROUP, question: "Cho thêm ví dụ với since", image: "data:image/png;base64,AAAA" });
    expect(res.status).toBe(200);
    expect(tutorMock.mock.calls[0][3]).toEqual([
      { role: "user", content: "Present perfect là gì?" },
      { role: "assistant", content: "have + V3" },
    ]);
    const saved = state.inserts.find((insert) => insert.table === "tutor_messages")?.values as Record<string, unknown>[];
    expect(saved.map((row) => [row.role, row.content, row.response_type])).toEqual([
      ["user", "Cho thêm ví dụ với since [ảnh]", undefined],
      ["assistant", "Ví dụ: since 2020", "answer"],
    ]);
    // The question keeps the request time; the answer takes the later DB default, so the pair sorts correctly.
    expect(saved[0].created_at).toEqual(expect.any(String));
    expect(saved[1].created_at).toBeUndefined();
    expect(state.inserts.find((insert) => insert.table === "tutor_messages")?.options).toEqual({ defaultToNull: false });
  });

  it("rule 12: 423 during a test for POST and GET, with no tutor call or write", async () => {
    state.locked = true;
    expect((await post({ group_id: GROUP, question: "hi" })).status).toBe(423);
    expect((await GET(new Request(`http://x/api/chat?group_id=${GROUP}`))).status).toBe(423);
    expect(tutorMock).not.toHaveBeenCalled();
    expect(state.inserts).toEqual([]);
  });

  it("returns only search steps of the trace and gives the tutor a time budget", async () => {
    tutorMock.mockResolvedValue({ type: "escalated", answer: "x", citations: [],
      trace: [{ action: "search", detail: "q" }, { action: "escalate", detail: "secret reason" }] });
    const body = await (await post({ group_id: GROUP, question: "hi" })).json();
    expect(body.trace).toEqual([{ action: "search", detail: "q" }]);
    expect(tutorMock.mock.calls[0][2].deadlineAt).toBeGreaterThan(Date.now());
  });

  it("GET validates group_id and returns messages oldest first", async () => {
    expect((await GET(new Request("http://x/api/chat?group_id=nope"))).status).toBe(400);
    state.rows = [{ role: "user", content: "a", response_type: null }, { role: "assistant", content: "b", response_type: "answer" }];
    const body = await (await GET(new Request(`http://x/api/chat?group_id=${GROUP}`))).json();
    expect(body.messages.map((m: { content: string }) => m.content)).toEqual(["a", "b"]);
  });
});
