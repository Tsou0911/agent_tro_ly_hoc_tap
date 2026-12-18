import { beforeEach, describe, expect, it, vi } from "vitest";

const STUDENT = "33333333-3333-4333-8333-333333333333";
const GROUP = "44444444-4444-4444-8444-444444444444";
const MATERIAL = "55555555-5555-4555-8555-555555555555";
const state = {
  user: STUDENT as string | null,
  role: "student",
  // What the caller's RLS-bound client returns for the material: null = not visible (unreleased, locked, other group).
  material: { id: MATERIAL, group_id: GROUP } as { id: string; group_id: string } | null,
  locked: false,
  writes: [] as { table: string; values: unknown; options: unknown }[],
};

vi.mock("server-only", () => ({}));
function chain(table: string) {
  const c: Record<string, unknown> = {};
  for (const name of ["select", "eq"]) c[name] = () => c;
  c.single = async () => ({ data: { role: state.role }, error: null });
  c.maybeSingle = async () => ({
    data: table === "materials" ? state.material
      : table === "groups" ? { id: GROUP, teacher_id: "t", language: "English" } : { group_id: GROUP },
    error: null,
  });
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user ? { id: state.user } : null }, error: state.user ? null : { message: "no session" } }) },
    from: chain,
    rpc: async (name: string) => ({ data: name === "active_test_lock" ? state.locked : null, error: null }),
  }),
}));
// The admin client can only write: reading the material through it would bypass material_visible.
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      upsert: async (values: unknown, options: unknown) => {
        state.writes.push({ table, values, options });
        return { error: null };
      },
    }),
  }),
}));

const { POST } = await import("./route");
const post = (body: unknown) => POST(new Request("http://x/api/materials/complete", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  state.user = STUDENT;
  state.role = "student";
  state.material = { id: MATERIAL, group_id: GROUP };
  state.locked = false;
  state.writes = [];
});

describe("POST /api/materials/complete (M6-05)", () => {
  it("records the completion once through the server client", async () => {
    const res = await post({ material_id: MATERIAL });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ material_id: MATERIAL, completed: true });
    expect(state.writes).toEqual([{
      table: "material_completions",
      values: { material_id: MATERIAL, group_id: GROUP, student_id: STUDENT },
      options: { onConflict: "material_id,student_id", ignoreDuplicates: true },
    }]);
  });

  it("403 for a material the student cannot see and for teachers; no write", async () => {
    state.material = null;
    expect((await post({ material_id: MATERIAL })).status).toBe(403);
    state.material = { id: MATERIAL, group_id: GROUP };
    state.role = "teacher";
    expect((await post({ material_id: MATERIAL })).status).toBe(403);
    expect(state.writes).toEqual([]);
  });

  it("401 without a session, 400 on a bad body, 423 during a test; no write", async () => {
    state.user = null;
    expect((await post({ material_id: MATERIAL })).status).toBe(401);
    state.user = STUDENT;
    expect((await post({ material_id: "not-a-uuid" })).status).toBe(400);
    expect((await post({ material_id: MATERIAL, student_id: STUDENT })).status).toBe(400);
    state.locked = true;
    expect((await post({ material_id: MATERIAL })).status).toBe(423);
    expect(state.writes).toEqual([]);
  });
});
