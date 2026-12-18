import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/i18n/vi", () => import("../../../lib/i18n/vi"));
vi.mock("@/lib/auth-path", () => import("../../../lib/auth-path"));
vi.mock("@/lib/api", () => import("../../../lib/api"));

const createClientMock = vi.fn();
const createAdminClientMock = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: createAdminClientMock,
}));
vi.mock("@/lib/rag/parser", () => ({
  MAX_DOCUMENT_BYTES: 4 * 1024 * 1024,
  parseDocument: vi.fn(),
}));
vi.mock("@/lib/progress/aims", () => import("../../../lib/progress/aims"));

const { POST: postGroup } = await import("./route");
const { DELETE: deleteMaterial } = await import("../materials/upload/route");
const { sortProgressRows } = await import("../../../components/learning/progress");

const TEACHER_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_ID = "33333333-3333-4333-8333-333333333333";
const GROUP_ID = "44444444-4444-4444-8444-444444444444";
const MATERIAL_ID = "55555555-5555-4555-8555-555555555555";

interface MockSessionOpts {
  userId?: string | null;
  role?: "teacher" | "student";
  groupTeacherId?: string | null;
  materialRow?: { id: string; file_url: string; group_id: string } | null;
  storageRemoveError?: { message: string; statusCode?: string } | null;
  adminDeleteError?: { code?: string; message: string } | null;
  rpcResult?: { data: unknown; error: { code?: string; message: string } | null };
  insertResult?: { data: unknown; error: { code?: string; message: string } | null };
}

function setupSupabase(opts: MockSessionOpts = {}) {
  const {
    userId = TEACHER_ID,
    role = "teacher",
    groupTeacherId = TEACHER_ID,
    materialRow = { id: MATERIAL_ID, file_url: `${GROUP_ID}/doc.pdf`, group_id: GROUP_ID },
    storageRemoveError = null,
    adminDeleteError = null,
    rpcResult = { data: { group_id: GROUP_ID, status: "active" }, error: null },
    insertResult = { data: { id: GROUP_ID, join_code: "AB12CD" }, error: null },
  } = opts;

  const storageRemove = vi.fn().mockResolvedValue({ data: [], error: storageRemoveError });
  const adminEqCalls: Array<[string, string]> = [];
  const adminDeleteResult = { error: adminDeleteError };
  const adminChain = {
    eq: vi.fn((col: string, val: string) => {
      adminEqCalls.push([col, val]);
      return adminEqCalls.length >= 2 ? Promise.resolve(adminDeleteResult) : adminChain;
    }),
  };
  const adminDelete = vi.fn(() => adminChain);
  const adminFrom = vi.fn(() => ({ delete: adminDelete }));

  createAdminClientMock.mockReturnValue({ from: adminFrom });

  const db = {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: userId ? { id: userId } : null },
        error: null,
      }),
    },
    rpc: vi.fn(() => ({ single: () => Promise.resolve(rpcResult) })),
    storage: {
      from: vi.fn(() => ({ remove: storageRemove })),
    },
    from: vi.fn((table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              single: () => Promise.resolve({ data: { role }, error: null }),
            }),
          }),
        };
      }
      if (table === "groups") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: groupTeacherId ? { id: GROUP_ID, teacher_id: groupTeacherId, language: "English" } : null,
                  error: null,
                }),
            }),
          }),
          insert: () => ({
            select: () => ({
              single: () => Promise.resolve(insertResult),
            }),
          }),
        };
      }
      if (table === "materials") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () => Promise.resolve({ data: materialRow, error: null }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  };

  createClientMock.mockResolvedValue(db);

  return { db, storageRemove, adminFrom, adminDelete, adminEqCalls };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/groups", () => {
  it("normalizes student join codes and rejects teachers joining", async () => {
    const mocks = setupSupabase({ userId: STUDENT_ID, role: "student" });
    const res = await postGroup(
      new Request("http://localhost/api/groups", {
        method: "POST",
        body: JSON.stringify({ join_code: " ab12cd " }),
      }),
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ id: GROUP_ID, status: "active" });
    expect(mocks.db.rpc).toHaveBeenCalledWith("join_group", { p_code: "AB12CD" });

    setupSupabase({ userId: TEACHER_ID, role: "teacher" });
    const teacherJoin = await postGroup(
      new Request("http://localhost/api/groups", {
        method: "POST",
        body: JSON.stringify({ join_code: "AB12CD" }),
      }),
    );
    expect(teacherJoin.status).toBe(403);
  });

  it("reports approval mode as pending and maps lock / expiry / unknown code to distinct errors", async () => {
    const join = () => postGroup(new Request("http://localhost/api/groups", {
      method: "POST", body: JSON.stringify({ join_code: "AB12CD" }),
    }));
    setupSupabase({ userId: STUDENT_ID, role: "student", rpcResult: { data: { group_id: GROUP_ID, status: "pending" }, error: null } });
    await expect((await join()).json()).resolves.toEqual({ id: GROUP_ID, status: "pending" });

    for (const [message, status, code] of [
      ["class locked", 403, "CLASS_LOCKED"],
      ["invite expired", 410, "INVITE_EXPIRED"],
      ["invalid join code", 404, "INVALID_CODE"],
    ] as const) {
      setupSupabase({ userId: STUDENT_ID, role: "student", rpcResult: { data: null, error: { code: "P0001", message } } });
      const res = await join();
      expect(res.status).toBe(status);
      expect(((await res.json()) as { code: string }).code).toBe(code);
    }
  });
});

describe("DELETE /api/materials/upload", () => {
  it("validates ownership and removes storage object + DB row", async () => {
    const mocks = setupSupabase();
    const res = await deleteMaterial(
      new Request("http://localhost/api/materials/upload", {
        method: "DELETE",
        body: JSON.stringify({ group_id: GROUP_ID, material_id: MATERIAL_ID }),
      }),
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ removed: true });
    expect(mocks.storageRemove).toHaveBeenCalledWith([`${GROUP_ID}/doc.pdf`]);
    expect(mocks.adminFrom).toHaveBeenCalledWith("materials");
    expect(mocks.adminEqCalls).toEqual([
      ["id", MATERIAL_ID],
      ["group_id", GROUP_ID],
    ]);
  });

  it("ignores storage 404 errors gracefully while failing on unexpected storage errors", async () => {
    const notFoundMocks = setupSupabase({
      storageRemoveError: { message: "Object not found", statusCode: "404" },
    });
    const okRes = await deleteMaterial(
      new Request(`http://localhost/api/materials/upload?group_id=${GROUP_ID}&material_id=${MATERIAL_ID}`, {
        method: "DELETE",
      }),
    );
    expect(okRes.status).toBe(200);
    await expect(okRes.json()).resolves.toEqual({ removed: true });
    expect(notFoundMocks.adminDelete).toHaveBeenCalledTimes(1);

    const errMocks = setupSupabase({
      storageRemoveError: { message: "Internal storage error", statusCode: "500" },
    });
    const failRes = await deleteMaterial(
      new Request("http://localhost/api/materials/upload", {
        method: "DELETE",
        body: JSON.stringify({ group_id: GROUP_ID, material_id: MATERIAL_ID }),
      }),
    );
    expect(failRes.status).toBe(502);
    expect(errMocks.adminDelete).not.toHaveBeenCalled();
  });

  it("returns 404 when material is missing in the specified group", async () => {
    setupSupabase({ materialRow: null });
    const res = await deleteMaterial(
      new Request("http://localhost/api/materials/upload", {
        method: "DELETE",
        body: JSON.stringify({ group_id: GROUP_ID, material_id: MATERIAL_ID }),
      }),
    );
    expect(res.status).toBe(404);
  });
});

describe("sortProgressRows", () => {
  it("places late and at_risk students before on_track and done students", () => {
    const rows = [
      { student: { id: "s1", name: "An" }, result: { pct: 100, parts: [], status: "done" as const } },
      { student: { id: "s2", name: "Bình" }, result: { pct: 60, parts: [], status: "on_track" as const } },
      { student: { id: "s3", name: "Chi" }, result: { pct: 25, parts: [], status: "at_risk" as const } },
      { student: { id: "s4", name: "Dũng" }, result: { pct: 40, parts: [], status: "late" as const } },
      { student: { id: "s5", name: "Em" }, result: { pct: 10, parts: [], status: "at_risk" as const } },
    ];

    const sorted = sortProgressRows(rows);
    expect(sorted.map((r) => r.student.id)).toEqual(["s4", "s5", "s3", "s2", "s1"]);
  });
});
