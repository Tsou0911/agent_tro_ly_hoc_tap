import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONSENT_VERSION } from "@/lib/consent";
import { resetRateLimits } from "@/lib/rate-limit";

const STUDENT = "22222222-2222-4222-8222-222222222222";
const SESSION = "66666666-6666-4666-8666-666666666666";

type Result = { data: unknown; error: { code: string; message: string } | null };
const state = {
  role: "student",
  consent: [] as { granted: boolean; policy_version: string }[],
  rpc: { data: { violations: 0, max: 3, action: "none" }, error: null } as Result,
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
    from: (table: string) => chain(() => (table === "profiles" ? [{ role: state.role }] : table === "consents" ? state.consent : [])),
    rpc: async () => { throw new Error("telemetry must not use the student's client for writes"); },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.calls.push({ name, args });
      return state.rpc;
    },
  }),
}));

const { POST } = await import("./route");
const event = (seq: number, type = "heartbeat", extra: Record<string, unknown> = {}) =>
  ({ seq, type, client_at: "2026-12-17T09:00:00.000Z", ...extra });
const send = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request("http://x/api/exam/telemetry", { method: "POST", body: JSON.stringify(body), headers }));

beforeEach(() => {
  resetRateLimits();
  state.role = "student";
  state.consent = [{ granted: true, policy_version: CONSENT_VERSION }];
  state.rpc = { data: { violations: 0, max: 3, action: "none" }, error: null };
  state.calls = [];
});

describe("POST /api/exam/telemetry", () => {
  it("is for students only", async () => {
    state.role = "teacher";
    expect((await send({ session_id: SESSION, events: [event(1)] })).status).toBe(403);
    expect(state.calls).toEqual([]);
  });

  it("stores nothing without the current telemetry consent (rule 13)", async () => {
    for (const consent of [[], [{ granted: false, policy_version: CONSENT_VERSION }], [{ granted: true, policy_version: "old" }]]) {
      state.consent = consent;
      const res = await send({ session_id: SESSION, events: [event(1, "paste")] });
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("CONSENT_REQUIRED");
    }
    expect(state.calls).toEqual([]);
  });

  it("passes the student, the events and the IP/user agent from the request headers to record_exam_events", async () => {
    const events = [event(4), event(5, "paste", { meta: { key: "v" } }), event(6, "text_injection", { meta: { added: "57" } })];
    const res = await send({ session_id: SESSION, events }, {
      "x-forwarded-for": "203.0.113.7, 10.0.0.1", "x-real-ip": "198.51.100.1", "user-agent": "Mozilla/5.0 Test",
    });
    expect(res.status).toBe(200);
    expect(state.calls).toEqual([{ name: "record_exam_events", args: {
      p_student_id: STUDENT, p_session_id: SESSION, p_events: events, p_ip: "203.0.113.7", p_user_agent: "Mozilla/5.0 Test",
    } }]);
  });

  it("falls back to x-real-ip and drops values that are not an IP address", async () => {
    await send({ session_id: SESSION, events: [event(1)] }, { "x-real-ip": "2001:db8::1" });
    await send({ session_id: SESSION, events: [event(2)] }, { "x-forwarded-for": "not-an-ip" });
    expect(state.calls.map((c) => [c.args.p_ip, c.args.p_user_agent])).toEqual([["2001:db8::1", null], [null, null]]);
  });

  it("refuses bad batches before any RPC: size, seq, server-only types, extra fields, big meta", async () => {
    const bad = [
      { session_id: SESSION, events: [] },
      { session_id: SESSION, events: Array.from({ length: 51 }, (_, i) => event(i + 1)) },
      { session_id: SESSION, events: [event(0)] },
      { session_id: SESSION, events: [event(1.5)] },
      { session_id: SESSION, events: [event(1, "ip_change")] },
      { session_id: SESSION, events: [event(1, "parallel_session")] },
      { session_id: SESSION, events: [event(1, "heartbeat", { client_at: "yesterday" })] },
      { session_id: SESSION, events: [event(1, "heartbeat", { ip: "1.2.3.4" })] },
      { session_id: SESSION, events: [event(1, "copy", { meta: { text: "x".repeat(201) } })] },
      { session_id: SESSION, events: [event(1, "copy", { meta: { a: "1", b: "2", c: "3", d: "4", e: "5", f: "6" } })] },
      { session_id: SESSION, events: [event(1)], ip: "1.2.3.4" },
      { session_id: "nope", events: [event(1)] },
    ];
    for (const body of bad) expect((await send(body)).status, JSON.stringify(body).slice(0, 80)).toBe(400);
    expect(state.calls).toEqual([]);
  });

  it("answers the policy outcome from the RPC", async () => {
    for (const action of ["none", "warn", "locked", "submitted"]) {
      state.rpc = { data: { violations: 3, max: 3, action }, error: null };
      const res = await send({ session_id: SESSION, events: [event(1, "blur")] });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ violations: 3, max: 3, action });
    }
  });

  it("maps another student's session to 403 and an expired session to 400", async () => {
    state.rpc = { data: null, error: { code: "42501", message: "permission denied" } };
    expect((await send({ session_id: SESSION, events: [event(1)] })).status).toBe(403);
    state.rpc = { data: null, error: { code: "P0001", message: "Bài kiểm tra đã hết hạn." } };
    const late = await send({ session_id: SESSION, events: [event(2)] });
    expect(late.status).toBe(400);
    expect((await late.json()).error).toBe("Bài kiểm tra đã hết hạn.");
  });
});
