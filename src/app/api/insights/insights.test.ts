import { beforeEach, describe, expect, it, vi } from "vitest";

const TEACHER = "11111111-1111-4111-8111-111111111111";
const GROUP = "44444444-4444-4444-8444-444444444444";
const state = { role: "teacher", owner: TEACHER, members: 5, adminFilters: [] as unknown[][] };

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
    auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) },
    from: (table: string) => chain(table, () => {
      if (table === "profiles") return { data: { role: state.role }, error: null };
      if (table === "groups") return { data: { id: GROUP, teacher_id: state.owner, language: "English" }, error: null };
      return { data: null, count: state.members, error: null };
    }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => chain(table, () => ({
      data: Array.from({ length: 5 }, (_, i) => ({ student_id: `s${i}`, response_type: "answer", citations: [{ title: "Unit 1", chunkIndex: 0 }] })),
      error: null,
    }), state.adminFilters),
  }),
}));

const { GET } = await import("./route");
const { resetRateLimits } = await import("@/lib/rate-limit");
const get = () => GET(new Request(`http://x/api/insights?group_id=${GROUP}`));

beforeEach(() => {
  Object.assign(state, { role: "teacher", owner: TEACHER, members: 5, adminFilters: [] });
  resetRateLimits();
});

describe("GET /api/insights (M8-12)", () => {
  it("counts the class's assistant turns of the last 7 days", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ hidden: false, questions: 5, top: [{ title: "Unit 1", asks: 5, students: 5 }] });
    expect(state.adminFilters).toEqual(expect.arrayContaining([
      ["tutor_messages", "eq", "group_id", GROUP],
      ["tutor_messages", "eq", "role", "assistant"],
    ]));
  });

  it("hides small classes and refuses students and other teachers", async () => {
    state.members = 4;
    expect(await (await get()).json()).toEqual({ hidden: true, students: 4 });
    state.role = "student";
    expect((await get()).status).toBe(403);
    state.role = "teacher";
    state.owner = "99999999-9999-4999-8999-999999999999";
    expect((await get()).status).toBe(403);
  });
});
