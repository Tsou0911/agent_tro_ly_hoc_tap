import { afterEach, describe, expect, it, vi } from "vitest";

const dbError = { current: null as null | { message: string } };
const captureException = vi.hoisted(() => vi.fn<(error: Error, context: object) => Promise<boolean>>());
vi.mock("@/lib/monitoring/sentry", () => ({ captureException }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: () => ({ select: () => ({ limit: async () => ({ error: dbError.current, status: dbError.current ? 500 : 200 }) }) }) }),
}));

const { GET } = await import("./route");
const get = (query = "", auth?: string) =>
  GET(new Request(`http://x/api/health${query}`, { headers: auth ? { authorization: auth } : {} }));

afterEach(() => {
  vi.unstubAllEnvs();
  dbError.current = null;
  vi.restoreAllMocks();
  captureException.mockClear();
});

describe("/api/health", () => {
  it("is public without deep", async () => {
    expect(await (await get()).json()).toMatchObject({ status: "ok" });
  });

  it("deep needs the cron secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    expect((await get("?deep=1")).status).toBe(401);
    expect((await get("?deep=1", "Bearer wrong")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await get("?deep=1", "Bearer ")).status).toBe(401);
    expect(captureException).not.toHaveBeenCalled();
  });

  it("deep reports the database", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    expect(await (await get("?deep=1", "Bearer s3cret-value")).json()).toEqual({ status: "ok", db: "ok" });
    expect(captureException).not.toHaveBeenCalled();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    dbError.current = { message: "" };
    const res = await get("?deep=1", "Bearer s3cret-value");
    expect([res.status, await res.json()]).toEqual([503, { status: "degraded", db: "error" }]);
    expect(log).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException.mock.calls[0][0].message).toBe("HTTP 500");
  });
});
