import { afterEach, describe, expect, it, vi } from "vitest";

const dbError = { current: null as null | { message: string } };
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: () => ({ select: () => ({ limit: async () => ({ error: dbError.current }) }) }) }),
}));

const { GET } = await import("./route");
const get = (query = "", auth?: string) =>
  GET(new Request(`http://x/api/health${query}`, { headers: auth ? { authorization: auth } : {} }));

afterEach(() => {
  vi.unstubAllEnvs();
  dbError.current = null;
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
  });

  it("deep reports the database", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    expect(await (await get("?deep=1", "Bearer s3cret-value")).json()).toEqual({ status: "ok", db: "ok" });
    dbError.current = { message: "down" };
    expect((await get("?deep=1", "Bearer s3cret-value")).status).toBe(503);
  });
});
