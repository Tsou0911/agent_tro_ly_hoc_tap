import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = { calls: [] as string[], removed: [] as string[][], recordings: [] as string[] };
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string) => {
      state.calls.push(name);
      return { data: { finalized: 2, events_deleted: 40, mewmew_deleted: 7, old_recordings: state.recordings }, error: null };
    },
    storage: { from: () => ({ remove: async (names: string[]) => { state.removed.push(names); return { data: [], error: null }; } }) },
  }),
}));

const { GET } = await import("./route");
const call = (auth?: string) => GET(new Request("http://x/api/cron/retention", { headers: auth ? { authorization: auth } : {} }));

beforeEach(() => {
  Object.assign(state, { calls: [], removed: [], recordings: [] });
  vi.stubEnv("CRON_SECRET", "s".repeat(32));
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/retention (M8-14)", () => {
  it("refuses anyone without the cron secret, and everyone when it is unset", async () => {
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    expect(state.calls).toEqual([]);
  });

  it("runs retention and removes old recordings through the Storage API in batches", async () => {
    state.recordings = Array.from({ length: 150 }, (_, i) => `g/s/q${i}.webm`);
    const res = await call(`Bearer ${"s".repeat(32)}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", finalized: 2, events_deleted: 40, mewmew_deleted: 7, recordings_removed: 150 });
    expect(state.calls).toEqual(["run_retention"]);
    expect(state.removed.map((b) => b.length)).toEqual([100, 50]);
  });
});
