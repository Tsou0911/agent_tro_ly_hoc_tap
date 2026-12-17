import { beforeEach, describe, expect, it, vi } from "vitest";

const STUDENT = "22222222-2222-4222-8222-222222222222";
const state = { role: "student", rpcs: [] as { name: string; args: unknown }[], latest: null as null | { granted: boolean; policy_version: string } };

vi.mock("server-only", () => ({}));
function chain(result: () => unknown) {
  const c: object = new Proxy({}, {
    get: (_, prop) => prop === "then" ? (resolve: (v: unknown) => void) => resolve(result()) : () => c,
  });
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: STUDENT } }, error: null }) },
    from: (table: string) => chain(() => ({ data: table === "profiles" ? { role: state.role } : state.latest, error: null })),
    rpc: async (name: string, args: unknown) => { state.rpcs.push({ name, args }); return { data: null, error: null }; },
  }),
}));

const deleted: unknown[][] = [];
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: (table: string) => ({ delete: () => ({ eq: async (...args: unknown[]) => { deleted.push([table, ...args]); return { error: null }; } }) }) }),
}));

const { POST } = await import("./route");
const { CONSENT_VERSION, hasConsent } = await import("@/lib/consent");
const { createClient } = await import("@/lib/supabase/server");
const post = (body: unknown) => POST(new Request("http://x/api/consents", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => Object.assign(state, { role: "student", rpcs: [], latest: null }));

describe("POST /api/consents (M8-01)", () => {
  it("records grants and withdrawals with the current text version, students only", async () => {
    expect((await post({ kind: "exam_telemetry", granted: true })).status).toBe(200);
    expect((await post({ kind: "exam_telemetry", granted: false })).status).toBe(200);
    expect(state.rpcs).toEqual([
      { name: "record_consent", args: { p_kind: "exam_telemetry", p_granted: true, p_version: CONSENT_VERSION } },
      { name: "record_consent", args: { p_kind: "exam_telemetry", p_granted: false, p_version: CONSENT_VERSION } },
    ]);
    expect((await post({ kind: "everything", granted: true })).status).toBe(400);
    state.role = "teacher";
    expect((await post({ kind: "exam_telemetry", granted: true })).status).toBe(403);
    expect(state.rpcs).toHaveLength(2);
  });
});

describe("withdrawing the writing baseline consent (M8-06)", () => {
  it("deletes every style sample of the student, and granting deletes nothing", async () => {
    deleted.length = 0;
    expect((await post({ kind: "writing_baseline", granted: true })).status).toBe(200);
    expect(deleted).toEqual([]);
    expect((await post({ kind: "writing_baseline", granted: false })).status).toBe(200);
    expect(deleted).toEqual([["writing_baselines", "student_id", STUDENT]]);
  });
});

describe("hasConsent", () => {
  it("counts only the latest grant of the current text", async () => {
    const db = (await createClient()) as never;
    expect(await hasConsent(db, STUDENT, "exam_telemetry")).toBe(false);
    state.latest = { granted: true, policy_version: CONSENT_VERSION };
    expect(await hasConsent(db, STUDENT, "exam_telemetry")).toBe(true);
    state.latest = { granted: true, policy_version: "2020-01-01" };
    expect(await hasConsent(db, STUDENT, "exam_telemetry")).toBe(false);
    state.latest = { granted: false, policy_version: CONSENT_VERSION };
    expect(await hasConsent(db, STUDENT, "exam_telemetry")).toBe(false);
  });
});
