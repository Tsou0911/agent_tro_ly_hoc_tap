import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = { calls: [] as string[], removed: [] as string[][], recordings: [] as string[], runError: null as object | null, noData: false, noKey: false, failBatches: [] as number[] };
const captureException = vi.hoisted(() => vi.fn<(error: Error, context: object) => Promise<boolean>>());
vi.mock("@/lib/monitoring/sentry", () => ({ captureException }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => state.noKey ? (() => { throw new Error("no service key"); })() : ({
    rpc: async (name: string) => {
      state.calls.push(name);
      if (state.runError || state.noData) return { data: null, error: state.runError };
      return { data: { finalized: 2, events_deleted: 40, mewmew_deleted: 7, old_recordings: state.recordings }, error: null };
    },
    storage: { from: () => ({ remove: async (names: string[]) => { state.removed.push(names); return { data: [], error: state.failBatches.includes(state.removed.length) ? new Error("storage down") : null }; } }) },
  }),
}));

const { GET } = await import("./route");
const call = (auth?: string) => GET(new Request("http://x/api/cron/retention", { headers: auth ? { authorization: auth } : {} }));

beforeEach(() => {
  Object.assign(state, { calls: [], removed: [], recordings: [], runError: null, noData: false, noKey: false, failBatches: [] });
  captureException.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("CRON_SECRET", "s".repeat(32));
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("GET /api/cron/retention (M8-14)", () => {
  it("refuses anyone without the cron secret, and everyone when it is unset", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    expect(state.calls).toEqual([]);
    expect(captureException).not.toHaveBeenCalled();
  });

  it("runs retention and removes old recordings through the Storage API in batches", async () => {
    state.recordings = Array.from({ length: 150 }, (_, i) => `g/s/q${i}.webm`);
    const res = await call(`Bearer ${"s".repeat(32)}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", finalized: 2, events_deleted: 40, mewmew_deleted: 7, recordings_removed: 150 });
    expect(state.calls).toEqual(["run_retention"]);
    expect(state.removed.map((b) => b.length)).toEqual([100, 50]);
    expect(captureException).not.toHaveBeenCalled();
  });

  it("reports a failed run_retention, whatever its code, without details", async () => {
    state.runError = { code: "23514", message: "check failed", details: "Failing row contains (x)", hint: "" };
    const res = await call(`Bearer ${"s".repeat(32)}`);
    expect([res.status, await res.json()]).toEqual([500, { status: "error" }]);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException.mock.calls[0][0].message).toBe("check failed");
    expect(captureException.mock.calls[0][1]).toMatchObject({ code: "23514" });
    expect(console.error).toHaveBeenCalledTimes(1);
    state.runError = null;
    state.noData = true;
    expect((await call(`Bearer ${"s".repeat(32)}`)).status).toBe(500);
    expect(captureException).toHaveBeenCalledTimes(2);
  });

  it("reports a thrown error once and still throws it", async () => {
    state.noKey = true;
    await expect(call(`Bearer ${"s".repeat(32)}`)).rejects.toThrow("no service key");
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException.mock.calls[0][0].message).toBe("no service key");
  });

  it("reports failed Storage batches once and still removes the others", async () => {
    state.recordings = Array.from({ length: 250 }, (_, i) => `g/s/q${i}.webm`);
    state.failBatches = [1, 2];
    const res = await call(`Bearer ${"s".repeat(32)}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", recordings_removed: 50 });
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException.mock.calls[0][0].message).toBe("storage down");
  });
});
