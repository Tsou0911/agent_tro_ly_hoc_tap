import { beforeEach, describe, expect, it, vi } from "vitest";

const TEACHER = "22222222-2222-4222-8222-222222222222";
const GROUP = "11111111-1111-4111-8111-111111111111";
const ID = "33333333-3333-4333-8333-333333333333";
const state = { user: TEACHER as string | null, role: "teacher", owner: TEACHER, error: null as { code: string; message: string } | null, deleted: [{ id: ID }], writes: [] as unknown[] };

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user ? { id: state.user } : null }, error: null }) },
    from: (table: string) => {
      const c: Record<string, unknown> = { then: (resolve: (v: unknown) => void) => resolve({ data: state.deleted, error: state.error }) };
      for (const name of ["select", "eq"]) c[name] = () => c;
      c.delete = () => { state.writes.push("delete"); return c; };
      c.insert = (value: unknown) => { state.writes.push(value); return c; };
      for (const name of ["single", "maybeSingle"]) c[name] = async () => table === "profiles" ? { data: { role: state.role }, error: null }
        : table === "groups" ? { data: { id: GROUP, teacher_id: state.owner, language: "English" }, error: null }
        : { data: state.error ? null : { id: ID }, error: state.error };
      return c;
    },
  }),
}));

const { DELETE, POST } = await import("./route");
const call = (handler: typeof POST, body: unknown) => handler(new Request("http://x/api/hints", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => Object.assign(state, { user: TEACHER, role: "teacher", owner: TEACHER, error: null, deleted: [{ id: ID }], writes: [] }));

describe("/api/hints (M9-02b)", () => {
  it("adds a hint in the teacher's own name and deletes one", async () => {
    expect(await (await call(POST, { group_id: GROUP, body: " yesterday → quá khứ ", question_id: ID })).json()).toEqual({ id: ID });
    expect(state.writes).toEqual([{ group_id: GROUP, body: "yesterday → quá khứ", question_id: ID, author_id: TEACHER }]);
    expect(await (await call(DELETE, { id: ID })).json()).toEqual({ ok: true });
  });

  it("401 signed out, 403 for students, another teacher's class and what RLS refuses; nothing is written before that", async () => {
    state.user = null;
    expect((await call(POST, { group_id: GROUP, body: "x" })).status).toBe(401);
    Object.assign(state, { user: TEACHER, role: "student" });
    expect([(await call(POST, { group_id: GROUP, body: "x" })).status, (await call(DELETE, { id: ID })).status]).toEqual([403, 403]);
    Object.assign(state, { role: "teacher", owner: "someone" });
    expect((await call(POST, { group_id: GROUP, body: "x" })).status).toBe(403);
    expect(state.writes).toEqual([]);
    Object.assign(state, { owner: TEACHER, error: { code: "42501", message: "rls" } });
    expect((await call(POST, { group_id: GROUP, body: "x", question_id: ID })).status).toBe(403);
  });

  it("404 for a hint that is gone or not theirs", async () => {
    state.deleted = [];
    expect((await call(DELETE, { id: ID })).status).toBe(404);
  });

  it("400 for two targets, an empty or too long body, and unknown fields", async () => {
    for (const bad of [{ body: "x", material_id: ID, question_id: ID }, { body: "  " }, { body: "x".repeat(501) }, { body: "x", author_id: ID }]) {
      expect((await call(POST, { group_id: GROUP, ...bad })).status).toBe(400);
    }
    expect(state.writes).toEqual([]);
  });
});
