import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";

const STUDENT = "22222222-2222-4222-8222-222222222222";
const state = { role: "student", locked: false, writes: [] as unknown[] };

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: STUDENT } }, error: null }) },
    rpc: async () => ({ data: state.locked, error: null }),
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: state.role }, error: null }) }) }) }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: (table: string) => ({ update: (names: object) => ({ eq: (column: string, id: string) => {
    state.writes.push([table, names, column, id]);
    return { select: () => ({ single: async () => ({ data: { id }, error: null }) }) };
  } }) }) }),
}));

const { PUT } = await import("./route");
const put = (body: object) => PUT(new Request("http://x/api/profile", { method: "PUT", body: JSON.stringify(body) }));

beforeEach(() => { resetRateLimits(); Object.assign(state, { role: "student", locked: false, writes: [] }); });

describe("PUT /api/profile", () => {
  it("saves trimmed names on the student's own row, an empty nickname as none", async () => {
    expect((await put({ full_name: "  Nguyễn Văn An ", nickname: " " })).status).toBe(200);
    expect(state.writes).toEqual([["profiles", { full_name: "Nguyễn Văn An", nickname: null }, "id", STUDENT]]);
  });

  it.each([
    { full_name: " ", nickname: "Mèo" },
    { full_name: "123 ...", nickname: "" },
    { full_name: "An\u202eB", nickname: "" },
    { full_name: "a".repeat(101), nickname: "" },
    { full_name: "An", nickname: "a".repeat(51) },
    { full_name: "An", nickname: "", role: "teacher" },
    { full_name: "An", nickname: "", id: "other" },
  ])("refuses %j", async (body) => {
    expect((await put(body)).status).toBe(400);
    expect(state.writes).toEqual([]);
  });

  it("refuses teachers and a student in an exam", async () => {
    state.role = "teacher";
    expect((await put({ full_name: "An", nickname: "" })).status).toBe(403);
    Object.assign(state, { role: "student", locked: true });
    expect((await put({ full_name: "An", nickname: "" })).status).toBe(423);
    expect(state.writes).toEqual([]);
  });
});
