import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";

const TEACHER = "11111111-1111-4111-8111-111111111111";
const GROUP = "44444444-4444-4444-8444-444444444444";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const state = {
  role: "teacher",
  owner: TEACHER,
  materials: [] as { id: string; prerequisite_id: string | null }[],
  updates: [] as { values: unknown; filters: [string, unknown][] }[],
  uploadError: "",
  room: true,
  quotaAsked: [] as unknown[],
  uploads: [] as unknown[],
  saved: 0,
  saveError: null as { code: string; message: string } | null,
  removed: 0,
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
    rpc: async () => { state.saved += 1; return { data: state.saveError ? null : A, error: state.saveError }; },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (_name: string, args: unknown) => { state.quotaAsked.push(args); return { data: state.room, error: null }; },
    storage: { from: () => ({
      upload: async (_key: string, file: unknown, opts: unknown) => { state.uploads.push([file instanceof ArrayBuffer, opts]); return { error: state.uploadError ? { message: state.uploadError } : null }; },
      remove: async () => { state.removed += 1; return { error: null }; },
    }) },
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

const parse = vi.fn();
vi.mock("@/lib/rag/parser", () => ({ MAX_DOCUMENT_BYTES: 4 * 1024 * 1024, parseDocument: (...args: unknown[]) => parse(...args) }));

const { PATCH } = await import("./route");
const uploads = await import("./upload/route");
const patch = (body: unknown) => PATCH(new Request("http://x/api/materials", { method: "PATCH", body: JSON.stringify(body) }));
const body = { group_id: GROUP, material_id: B, release_at: "2026-12-20T01:00:00.000Z", prerequisite_id: A };

beforeEach(() => {
  state.role = "teacher";
  state.owner = TEACHER;
  state.materials = [{ id: A, prerequisite_id: null }, { id: B, prerequisite_id: null }];
  state.updates = [];
  state.uploadError = "";
  state.room = true;
  state.quotaAsked = [];
  state.uploads = [];
  state.saved = 0;
  state.saveError = null;
  state.removed = 0;
  resetRateLimits();
  parse.mockReset().mockResolvedValue({ chunks: ["Present perfect"], meta: [null], ext: "txt", kind: "document", durationSeconds: null });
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

describe("POST /api/materials/upload (AUD-04)", () => {
  const upload = () => {
    const form = new FormData();
    form.append("group_id", GROUP);
    form.append("file", new File(["Present perfect: have + V3."], "bai-1.txt"));
    return uploads.POST(new Request("http://x/api/materials/upload", { method: "POST", body: form }));
  };

  it("answers 413 STORAGE_QUOTA before parsing when the file does not fit", async () => {
    state.room = false;
    const full = await upload();
    expect(full.status).toBe(413);
    expect(await full.json()).toMatchObject({ code: "STORAGE_QUOTA" });
    expect(state.quotaAsked).toEqual([{ p_group_id: GROUP, p_bytes: 27 }]);
    expect(parse).not.toHaveBeenCalled();
    expect(state.uploads).toEqual([]);
  });

  it("uploads with the server client and saves the material only when Storage took the file", async () => {
    state.uploadError = "Bad gateway";
    expect((await upload()).status).toBe(502);
    expect(state.saved).toBe(0);
    state.uploadError = "";
    expect((await upload()).status).toBe(200);
    expect(state.saved).toBe(1);
    // Bytes, so storage-js uses the type the server chose instead of the browser's.
    expect(state.uploads.at(-1)).toEqual([true, { contentType: "text/plain; charset=utf-8", upsert: false }]);
  });

  it("removes the file after a definite refusal and keeps it when the save may have been committed", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const code of ["P0001", "42501", "PGRST301", "PGRST202"]) {
      state.removed = 0;
      state.saveError = { code, message: "refused" };
      expect((await upload()).status).toBeGreaterThanOrEqual(400);
      expect([code, state.removed]).toEqual([code, 1]);
    }
    expect(warn).not.toHaveBeenCalled();
    state.removed = 0;
    for (const code of ["", "08006", "PGRST003"]) {
      state.saveError = { code, message: "fetch failed" };
      expect((await upload()).status).toBe(500);
    }
    expect(state.removed).toBe(0);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });
});
