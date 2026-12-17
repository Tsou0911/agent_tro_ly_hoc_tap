import { beforeEach, describe, expect, it, vi } from "vitest";

const STUDENT = "33333333-3333-4333-8333-333333333333";
const GROUP = "44444444-4444-4444-8444-444444444444";
const state = { user: STUDENT as string | null, locked: false };
const TABLES: Record<string, unknown[]> = {
  skill_mastery: [{ skill: "listening", mastery_prob: 0.8 }, { skill: "speaking", mastery_prob: 0.5 }, { skill: "writing", mastery_prob: 0.9 }],
  practice_sessions: [{ mode: "speaking", created_at: "2026-12-16T08:00:00Z" }],
  aims: [{ title: "Unit 2 small talk", target_listening: 0, target_writing: 0, target_speaking_mins: 20 }],
};
const completeMock = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: () => {} }));
vi.mock("@/lib/llm/client", () => ({ complete: (...args: unknown[]) => completeMock(...args) }));
vi.mock("@/lib/llm/resolve", () => ({ withLlm: (_g: unknown, _s: unknown, run: (llm: unknown) => unknown) => run({}) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

function chain(rows: unknown[]) {
  const c: Record<string, unknown> = {};
  for (const name of ["select", "eq", "lte", "gte", "order", "limit"]) c[name] = () => c;
  c.maybeSingle = async () => ({ data: { id: GROUP, teacher_id: "t", language: "English" }, error: null });
  c.single = async () => ({ data: { role: "student" }, error: null });
  c.then = (resolve: (v: unknown) => void) => resolve({ data: rows, error: null });
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user ? { id: state.user } : null }, error: state.user ? null : { message: "no session" } }) },
    from: (table: string) => chain(TABLES[table] ?? []),
    rpc: async (name: string) => ({ data: name === "active_test_lock" ? state.locked : null, error: null }),
  }),
}));

const { GET, POST } = await import("./route");
const get = (groupId: string) => GET(new Request(`http://x/api/practice?group_id=${groupId}`));
const post = (body: unknown) => POST(new Request("http://x/api/practice", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  state.user = STUDENT;
  state.locked = false;
  completeMock.mockReset();
});

describe("/api/practice adaptive (C-35)", () => {
  it("GET returns the deterministic pick for the student", async () => {
    const res = await get(GROUP);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ mode: "speaking", level: "progressing", topic: "Unit 2 small talk", reason_code: "weakest" });
  });

  it("GET: 401 without a session, 400 on a bad group_id, 423 during a test", async () => {
    expect((await get("nope")).status).toBe(400);
    state.locked = true;
    expect((await get(GROUP)).status).toBe(423);
    state.user = null;
    expect((await get(GROUP)).status).toBe(401);
  });

  it("POST passes the level to the roleplay model and rejects an unknown level", async () => {
    completeMock.mockResolvedValue("Hi! Where are you going?");
    const res = await post({ action: "roleplay", group_id: GROUP, topic: "Small talk", level: "starting", input_summary: "Hello", history: [] });
    expect(await res.json()).toEqual({ reply: "Hi! Where are you going?", no_ai: false });
    const messages = completeMock.mock.calls[0][2] as { role: string; content: string }[];
    expect(messages[0].content).toContain("starting =");
    expect(JSON.parse(messages[1].content)).toMatchObject({ level: "starting", topic: "Small talk" });
    expect((await post({ action: "roleplay", group_id: GROUP, topic: "x", level: "expert", input_summary: "Hello" })).status).toBe(400);
    expect(completeMock).toHaveBeenCalledTimes(1);
  });
});
