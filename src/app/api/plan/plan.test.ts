import { beforeEach, describe, expect, it, vi } from "vitest";

const STUDENT = "22222222-2222-4222-8222-222222222222";
const GROUP = "44444444-4444-4444-8444-444444444444";
const state = { role: "student", locked: false, calls: [] as unknown[][], done: null as object | null };

vi.mock("server-only", () => ({}));
function chain(table: string, result: () => unknown, log?: unknown[][]) {
  const c: object = new Proxy({}, {
    get: (_, prop) => {
      if (prop === "then") return (resolve: (v: unknown) => void) => resolve(result());
      return (...args: unknown[]) => { log?.push([table, String(prop), ...args]); return c; };
    },
  });
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: STUDENT } }, error: null }) },
    from: (table: string) => chain(table, () => {
      if (table === "profiles") return { data: { role: state.role }, error: null };
      if (table === "groups") return { data: { id: GROUP, teacher_id: "t", language: "English" }, error: null };
      if (table === "memberships") return { data: { status: "active" }, error: null };
      if (table === "study_plan_items") return { data: state.done ? [state.done] : [], error: null };
      if (table === "activity_events") return { data: [{ event_type: "listening_done", created_at: new Date().toISOString() }], error: null };
      return { data: [ // skill_mastery: reading is weakest
        { skill: "reading", mastery_prob: 0.1 }, { skill: "listening", mastery_prob: 0.4 },
        { skill: "speaking", mastery_prob: 0.5 }, { skill: "writing", mastery_prob: 0.6 },
      ], error: null };
    }),
    rpc: async (name: string) => name === "active_test_lock"
      ? { data: state.locked, error: null }
      : { data: [
        { id: "doc1", kind: "document", unlocked: true, completed: false },
        { id: "doc0", kind: "document", unlocked: true, completed: true },
        { id: "lock", kind: "document", unlocked: false, completed: false },
      ], error: null },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: (table: string) => chain(table, () => ({ data: null, error: null }), state.calls) }),
}));

const { POST } = await import("./route");
const { resetRateLimits } = await import("@/lib/rate-limit");
const post = (body: unknown) => POST(new Request("http://x/api/plan", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  Object.assign(state, { role: "student", locked: false, calls: [], done: null });
  resetRateLimits();
});

describe("POST /api/plan (M8-11)", () => {
  it("replaces this week's items from today on, starting with the weakest skill and an unfinished released material", async () => {
    const res = await post({ group_id: GROUP, minutes_per_day: 20 });
    expect(res.status).toBe(200);
    const { week_start, items } = await res.json();
    expect(items[0]).toMatchObject({ skill: "reading", minutes: 20, material_id: "doc1" });
    expect(items.map((i: { material_id: string | null }) => i.material_id)).not.toContain("lock");
    const del = state.calls.filter((c) => c[0] === "study_plan_items" && c[1] === "eq").map((c) => c.slice(2));
    expect(del).toEqual([["group_id", GROUP], ["student_id", STUDENT], ["week_start", week_start]]);
    const insert = state.calls.find((c) => c[1] === "insert")?.[2] as { student_id: string }[];
    expect(insert).toHaveLength(items.length);
    expect(insert.every((row) => row.student_id === STUDENT)).toBe(true);
  });

  it("keeps today's item once it is done and plans from tomorrow", async () => {
    const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    state.done = { day: today, skill: "listening", minutes: 30, material_id: null };
    const { items } = await (await post({ group_id: GROUP, minutes_per_day: 45 })).json();
    expect(items[0]).toEqual(state.done);
    const from = state.calls.find((c) => c[1] === "gte")?.[3] as string;
    expect(from > today).toBe(true);
    const insert = (state.calls.find((c) => c[1] === "insert")?.[2] ?? []) as { day: string }[]; // none on a Sunday
    expect(insert.every((row) => row.day > today)).toBe(true);
  });

  it("refuses teachers, bad input and students in an exam", async () => {
    expect((await post({ group_id: GROUP, minutes_per_day: 2 })).status).toBe(400);
    state.locked = true;
    expect((await post({ group_id: GROUP, minutes_per_day: 20 })).status).toBe(423);
    state.role = "teacher";
    expect((await post({ group_id: GROUP, minutes_per_day: 20 })).status).toBe(403);
    expect(state.calls).toEqual([]);
  });
});
