import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONSENT_VERSION } from "@/lib/consent";

const STUDENT = "22222222-2222-4222-8222-222222222222";
const TEST = "55555555-5555-4555-8555-555555555555";
const Q1 = "99999999-9999-4999-8999-999999999991";
const state = {
  role: "student",
  lockdown: "off",
  consent: [] as { granted: boolean; policy_version: string }[],
  calls: [] as { name: string; args: Record<string, unknown> }[],
};

vi.mock("server-only", () => ({}));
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
    auth: { getUser: async () => ({ data: { user: { id: STUDENT } }, error: null }) },
    from: (table: string) => chain(() => (table === "profiles" ? [{ role: state.role }]
      : table === "tests" ? [{ lockdown: state.lockdown }]
      : state.consent)),
    rpc: async () => { throw new Error("SEC-01: submit_test runs with the service role, never the student's client"); },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => chain(() => [{ config_key: "a".repeat(64) }]),
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.calls.push({ name, args });
      return { data: "attempt-1", error: null };
    },
  }),
}));

const { PUT } = await import("./route");
const submit = async () => {
  const res = await PUT(new Request("http://x/api/tests", { method: "PUT", body: JSON.stringify({ test_id: TEST, answers: { [Q1]: "a" } }) }));
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  state.role = "student";
  state.lockdown = "off";
  state.consent = [];
  state.calls = [];
});

describe("PUT /api/tests (submit, SEC-01)", () => {
  it("submits for the signed-in student with the service role", async () => {
    expect(await submit()).toEqual({ status: 200, body: { id: "attempt-1" } });
    expect(state.calls).toEqual([{ name: "submit_test", args: { p_test_id: TEST, p_answers: { [Q1]: "a" }, p_student_id: STUDENT } }]);
  });

  it("runs no RPC for a teacher, outside SEB on a strict test, or without consent on a proctored test", async () => {
    state.role = "teacher";
    expect((await submit()).status).toBe(403);
    state.role = "student";
    state.lockdown = "strict";
    state.consent = [{ granted: true, policy_version: CONSENT_VERSION }];
    expect(await submit()).toMatchObject({ status: 403, body: { code: "SEB_REQUIRED" } });
    state.lockdown = "web";
    state.consent = [{ granted: false, policy_version: CONSENT_VERSION }];
    expect(await submit()).toMatchObject({ status: 403, body: { code: "CONSENT_REQUIRED" } });
    expect(state.calls).toEqual([]);
    state.consent = [{ granted: true, policy_version: CONSENT_VERSION }];
    expect((await submit()).status).toBe(200);
    expect(state.calls).toHaveLength(1);
  });
});
