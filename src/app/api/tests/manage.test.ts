import { beforeEach, describe, expect, it, vi } from "vitest";

const TEACHER = "11111111-1111-4111-8111-111111111111";
const GROUP = "44444444-4444-4444-8444-444444444444";
const TEST = "55555555-5555-4555-8555-555555555555";
const QUESTION = "99999999-9999-4999-8999-999999999991";
const state = { role: "teacher", owner: TEACHER, found: true, rpcs: [] as unknown[], removed: [] as string[], removeError: null as Error | null };

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    const row = (table: string) => table === "profiles" ? { role: state.role }
      : table === "groups" ? { id: GROUP, teacher_id: state.owner, language: "English" }
      : !state.found ? null
      : table === "test_questions" ? { test_id: TEST } : { id: TEST, group_id: GROUP };
    return {
      auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) },
      from: (table: string) => {
        const one = async () => ({ data: row(table), error: null });
        return { select: () => ({ eq: () => ({ single: one, maybeSingle: one }) }) };
      },
      rpc: async (name: string, args: unknown) => {
        state.rpcs.push([name, args]);
        return { data: name === "delete_test" ? ["g/own.mp3"] : 3, error: null };
      },
    };
  },
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: { from: () => ({ remove: async (paths: string[]) => { state.removed.push(...paths); return { error: state.removeError }; } }) },
  }),
}));

const { DELETE, PATCH } = await import("./route");
const send = async (handler: typeof PATCH, method: string, body: unknown) => {
  const res = await handler(new Request("http://x/api/tests", { method, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};
const fix = (body: object = {}) => send(PATCH, "PATCH", { question_id: QUESTION, correct_answer: " B ", ...body });
const remove = () => send(DELETE, "DELETE", { test_id: TEST });

beforeEach(() => Object.assign(state, { role: "teacher", owner: TEACHER, found: true, rpcs: [], removed: [], removeError: null }));

describe("correcting a key and deleting a test", () => {
  it("regrades through fix_answer_key and says how many scores changed", async () => {
    expect(await fix()).toEqual({ status: 200, body: { rescored: 3 } });
    expect(state.rpcs).toEqual([["fix_answer_key", { p_question_id: QUESTION, p_correct_answer: "B" }]]);
    expect((await fix({ correct_answer: " " })).status).toBe(400);
  });

  it("deletes the test, then its audio; a file that stays does not fail the request", async () => {
    expect((await remove()).status).toBe(200);
    expect(state.rpcs).toEqual([["delete_test", { p_test_id: TEST }]]);
    expect(state.removed).toEqual(["g/own.mp3"]);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    state.removeError = new Error("storage down");
    expect((await remove()).status).toBe(200);
    expect(log).toHaveBeenCalledOnce();
  });

  it("refuses students, other teachers and unknown ids before any write", async () => {
    state.role = "student";
    expect([(await fix()).status, (await remove()).status]).toEqual([403, 403]);
    state.role = "teacher";
    state.owner = "someone-else";
    expect([(await fix()).status, (await remove()).status]).toEqual([403, 403]);
    state.found = false;
    expect([(await fix()).status, (await remove()).status]).toEqual([404, 404]);
    expect(state.rpcs).toEqual([]);
  });
});
