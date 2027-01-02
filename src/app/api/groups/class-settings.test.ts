import { beforeEach, describe, expect, it, vi } from "vitest";

const createClientMock = vi.fn();
const createAdminClientMock = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: createAdminClientMock }));

const { PATCH: patchSettings } = await import("./route");
const { PATCH: patchMember } = await import("./members/route");

const TEACHER = "11111111-1111-4111-8111-111111111111";
const OTHER_TEACHER = "22222222-2222-4222-8222-222222222222";
const STUDENT = "33333333-3333-4333-8333-333333333333";
const GROUP = "44444444-4444-4444-8444-444444444444";

type Result = { data: unknown; error: { code?: string; message: string } | null };
type Call = [string, ...unknown[]];

/** Chainable fake: records every call and resolves to the next queued result of its table (the last one repeats). */
function fakeClient(queues: Record<string, Result[]>, calls: Record<string, Call[]>) {
  return {
    from: (table: string) => {
      const queue = queues[table] ?? [];
      const result = (queue.length > 1 ? queue.shift() : queue[0]) ?? { data: null, error: null };
      const log = (calls[table] ??= []);
      const chain: object = new Proxy({}, {
        get: (_, prop) => prop === "then"
          ? (resolve: (v: unknown) => void) => resolve(result)
          : (...args: unknown[]) => { log.push([String(prop), ...args]); return chain; },
      });
      return chain;
    },
  };
}

function setup(opts: { user?: string; role?: "teacher" | "student"; groups?: Result[]; admin?: Result[] } = {}) {
  const { user = TEACHER, role = "teacher" } = opts;
  const calls: Record<string, Call[]> = {};
  const adminCalls: Record<string, Call[]> = {};
  const db = fakeClient({
    profiles: [{ data: { role }, error: null }],
    groups: [{ data: { id: GROUP, teacher_id: TEACHER, language: "English" }, error: null }, ...(opts.groups ?? [])],
  }, calls);
  createClientMock.mockResolvedValue({ ...db, auth: { getUser: async () => ({ data: { user: { id: user } }, error: null }) } });
  createAdminClientMock.mockReturnValue(fakeClient({ memberships: opts.admin ?? [] }, adminCalls));
  return { calls, adminCalls };
}

const settings = (body: unknown) =>
  patchSettings(new Request("http://app.test/api/groups", { method: "PATCH", body: JSON.stringify(body) }));
const member = (body: unknown) =>
  patchMember(new Request("http://app.test/api/groups/members", { method: "PATCH", body: JSON.stringify(body) }));
const updates = (log: Call[] = []) => log.filter(([method]) => method === "update").map(([, payload]) => payload);

beforeEach(() => vi.clearAllMocks());

describe("PATCH /api/groups (class settings)", () => {
  it("is for the owning teacher only", async () => {
    setup({ user: STUDENT, role: "student" });
    expect((await settings({ group_id: GROUP, locked: true })).status).toBe(403);
    const other = setup({ user: OTHER_TEACHER });
    expect((await settings({ group_id: GROUP, locked: true })).status).toBe(403);
    expect(updates(other.calls.groups)).toEqual([]);
  });

  it("rejects an empty change, unknown keys and a bad expiry", async () => {
    setup();
    expect((await settings({ group_id: GROUP })).status).toBe(400);
    expect((await settings({ group_id: GROUP, name: "x" })).status).toBe(400);
    expect((await settings({ group_id: GROUP, invite_expires_at: "tomorrow" })).status).toBe(400);
    expect((await settings({ group_id: GROUP, join_mode: "open" })).status).toBe(400);
  });

  it("saves join mode, expiry and lock as given", async () => {
    const saved = { join_mode: "approval", invite_expires_at: "2026-12-20T03:00:00+00:00", locked: true, join_code: "AB12CD" };
    const { calls } = setup({ groups: [{ data: saved, error: null }] });
    const res = await settings({ group_id: GROUP, join_mode: "approval", invite_expires_at: "2026-12-20T10:00:00+07:00", locked: true });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual(saved);
    expect(updates(calls.groups)).toEqual([{ join_mode: "approval", invite_expires_at: "2026-12-20T10:00:00+07:00", locked: true }]);
    expect(calls.groups).toContainEqual(["eq", "id", GROUP]);
  });

  it("regenerates the join code and retries a collision", async () => {
    const { calls } = setup({
      groups: [
        { data: null, error: { code: "23505", message: "duplicate" } },
        { data: { join_code: "ZX98YW" }, error: null },
      ],
    });
    const res = await settings({ group_id: GROUP, regenerate_code: true, invite_expires_at: null });
    expect(res.status).toBe(200);
    const payloads = updates(calls.groups) as { join_code: string; invite_expires_at: null }[];
    expect(payloads).toHaveLength(2);
    for (const payload of payloads) {
      expect(payload.join_code).toMatch(/^[a-z0-9]{8}$/);
      expect(payload.invite_expires_at).toBeNull();
    }
  });
});

describe("PATCH /api/groups/members (approve / reject / remove)", () => {
  it("is for the owning teacher only", async () => {
    const student = setup({ user: STUDENT, role: "student" });
    expect((await member({ group_id: GROUP, student_id: STUDENT, status: "active" })).status).toBe(403);
    const other = setup({ user: OTHER_TEACHER });
    expect((await member({ group_id: GROUP, student_id: STUDENT, status: "removed" })).status).toBe(403);
    expect(createAdminClientMock).not.toHaveBeenCalled();
    expect(student.adminCalls).toEqual({});
    expect(other.adminCalls).toEqual({});
  });

  it("validates the body", async () => {
    setup();
    expect((await member({ group_id: GROUP, student_id: STUDENT, status: "pending" })).status).toBe(400);
    expect((await member({ group_id: GROUP, student_id: "x", status: "active" })).status).toBe(400);
  });

  it("approves only a pending member", async () => {
    const { adminCalls } = setup({ admin: [{ data: { student_id: STUDENT, status: "active" }, error: null }] });
    const res = await member({ group_id: GROUP, student_id: STUDENT, status: "active" });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ student_id: STUDENT, status: "active" });
    expect(adminCalls.memberships).toEqual(expect.arrayContaining([
      ["update", { status: "active", joined_at: expect.any(String) }],
      ["eq", "group_id", GROUP],
      ["eq", "student_id", STUDENT],
      ["in", "status", ["pending"]],
    ]));
  });

  it("rejects or removes pending and active members, and 404s when nothing matches", async () => {
    const { adminCalls } = setup({ admin: [{ data: { student_id: STUDENT, status: "removed" }, error: null }] });
    expect((await member({ group_id: GROUP, student_id: STUDENT, status: "removed" })).status).toBe(200);
    expect(adminCalls.memberships).toContainEqual(["in", "status", ["pending", "active"]]);

    setup({ admin: [{ data: null, error: null }] });
    expect((await member({ group_id: GROUP, student_id: STUDENT, status: "active" })).status).toBe(404);
  });
});
