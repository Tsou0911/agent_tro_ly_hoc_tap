import { beforeEach, describe, expect, it, vi } from "vitest";

const TEACHER = "11111111-1111-4111-8111-111111111111";
const GROUP = "44444444-4444-4444-8444-444444444444";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const state = {
  role: "teacher",
  owner: TEACHER,
  materials: [] as { id: string; prerequisite_id: string | null }[],
  updates: [] as { values: unknown; filters: [string, unknown][] }[],
};

vi.mock("server-only", () => ({}));

/** Every query resolves to the table's rows; .single()/.maybeSingle() to the first row. */
function chain(rows: () => unknown[]) {
  let single = false;
  const c: object = new Proxy({}, {
    get: (_, prop) => {
      if (prop === "then") {
        const data = rows();
        return (resolve: (v: unknown) => void) => resolve({ data: single ? data[0] ?? null : data, error: null });
      }
      if (prop === "single" || prop === "maybeSingle") single = true;
      return () => c;
    },
  });
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) },
    from: (table: string) => chain(() =>
      table === "profiles" ? [{ role: state.role }]
        : table === "groups" ? [{ id: GROUP, teacher_id: state.owner, language: "English" }]
          : state.materials),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      update: (values: unknown) => {
        const filters: [string, unknown][] = [];
        const q = { eq: (col: string, val: unknown) => { filters.push([col, val]); return q; }, then: (r: (v: unknown) => void) => r({ error: null }) };
        state.updates.push({ values, filters });
        return q;
      },
    }),
  }),
}));

const { PATCH } = await import("./route");
const patch = (body: unknown) => PATCH(new Request("http://x/api/materials", { method: "PATCH", body: JSON.stringify(body) }));
const body = { group_id: GROUP, material_id: B, release_at: "2026-12-20T01:00:00.000Z", prerequisite_id: A };

beforeEach(() => {
  state.role = "teacher";
  state.owner = TEACHER;
  state.materials = [{ id: A, prerequisite_id: null }, { id: B, prerequisite_id: null }];
  state.updates = [];
});

describe("PATCH /api/materials (M6-06)", () => {
  it("is for the owning teacher only", async () => {
    state.role = "student";
    expect((await patch(body)).status).toBe(403);
    state.role = "teacher";
    state.owner = "someone-else";
    expect((await patch(body)).status).toBe(403);
    expect(state.updates).toEqual([]);
  });

  it("validates the body and the prerequisite", async () => {
    expect((await patch({ ...body, release_at: "next week" })).status).toBe(400);
    expect((await patch({ ...body, prerequisite_id: B })).status).toBe(400);
    expect((await patch({ ...body, prerequisite_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" })).status).toBe(400);
    expect(state.updates).toEqual([]);
  });

  it("refuses a prerequisite loop with 409", async () => {
    state.materials = [{ id: A, prerequisite_id: B }, { id: B, prerequisite_id: null }];
    const res = await patch(body);
    expect(res.status).toBe(409);
    expect(state.updates).toEqual([]);
  });

  it("saves release time and prerequisite of a material in the group", async () => {
    const res = await patch(body);
    expect(res.status).toBe(200);
    expect(state.updates).toEqual([{
      values: { release_at: body.release_at, prerequisite_id: A },
      filters: [["id", B], ["group_id", GROUP]],
    }]);
    expect((await patch({ ...body, material_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" })).status).toBe(404);
  });
});
