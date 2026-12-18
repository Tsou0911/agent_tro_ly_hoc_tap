import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "a".repeat(64);
const state = { lockdown: "strict", key: KEY as string | null, session: { test_id: "test-1" } as { test_id: string } | null };

vi.mock("server-only", () => ({}));
function chain(result: () => unknown) {
  const c: object = new Proxy({}, { get: (_, prop) => prop === "then" ? (resolve: (v: unknown) => void) => resolve(result()) : () => c });
  return c;
}
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: () => chain(() => ({ data: state.key ? { config_key: state.key } : null, error: null })) }),
}));
const ctx = {
  db: { from: (table: string) => chain(() => ({ data: table === "exam_sessions" ? state.session : { lockdown: state.lockdown }, error: null })) },
} as never;

const { isValidSebRequest, requireSeb, sebConfigKeyHash } = await import("./seb");
const URL_ = "https://app.example.test/api/exam?x=1";
const request = (hash?: string, url = URL_) => new Request(url, { method: "POST", headers: hash ? { "X-SafeExamBrowser-ConfigKeyHash": hash } : {} });

beforeEach(() => Object.assign(state, { lockdown: "strict", key: KEY, session: { test_id: "test-1" } }));

describe("Safe Exam Browser check (M8-08)", () => {
  it("hashes the URL without fragment followed by the Config Key, as SEB does", () => {
    const expected = createHash("sha256").update(URL_ + KEY).digest("hex");
    expect(sebConfigKeyHash(`${URL_}#part`, KEY)).toBe(expected);
    expect(isValidSebRequest(request(expected), KEY)).toBe(true);
    expect(isValidSebRequest(request(expected.toUpperCase()), KEY)).toBe(true);
    expect(isValidSebRequest(request(sebConfigKeyHash(URL_, "b".repeat(64))), KEY)).toBe(false);
    expect(isValidSebRequest(request(expected, "https://app.example.test/api/exam?x=2"), KEY)).toBe(false);
    expect(isValidSebRequest(request(), KEY)).toBe(false);
  });

  it("guards only strict tests, by test or by the student's session", async () => {
    const good = request(sebConfigKeyHash(URL_, KEY));
    await expect(requireSeb(good, ctx, { testId: "test-1" })).resolves.toBe("strict");
    await expect(requireSeb(good, ctx, { sessionId: "s" })).resolves.toBe("strict");
    await expect(requireSeb(request(), ctx, { sessionId: "s" })).rejects.toMatchObject({ status: 403, code: "SEB_REQUIRED" });
    state.key = null; // strict test without a stored key refuses everyone
    await expect(requireSeb(good, ctx, { testId: "test-1" })).rejects.toMatchObject({ status: 403 });
    state.lockdown = "web";
    await expect(requireSeb(request(), ctx, { testId: "test-1" })).resolves.toBe("web");
    state.session = null; // a session the student cannot see: no check here, the RPC that follows refuses it
    await expect(requireSeb(request(), ctx, { sessionId: "s" })).resolves.toBeNull();
  });
});
