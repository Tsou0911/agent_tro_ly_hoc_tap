import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/i18n/vi", () => import("../../../../lib/i18n/vi"));
vi.mock("@/lib/api", () => import("../../../../lib/api"));
vi.mock("@/lib/crypto/secret-box", () => import("../../../../lib/crypto/secret-box"));
vi.mock("@/lib/llm/presets", () => import("../../../../lib/llm/presets"));
vi.mock("@/lib/llm/resolve", () => ({ trialDailyCap: () => 50 }));
vi.mock("@/lib/llm/client", () => import("../../../../lib/llm/client"));
vi.mock("@/lib/llm/settings", () => import("../../../../lib/llm/settings"));
vi.mock("@/lib/rate-limit", () => import("../../../../lib/rate-limit"));

const TEACHER = "11111111-1111-4111-8111-111111111111";
const db = { role: "teacher", stored: null as Record<string, unknown> | null, writes: [] as Record<string, unknown>[] };

// Minimal chainable fake: every filter returns the chain; terminal calls resolve to the stored row.
function chain(onWrite?: (values: Record<string, unknown>) => void) {
  const c: Record<string, unknown> = {};
  const result = async () => ({ data: db.stored, error: null });
  for (const name of ["select", "eq", "gte", "order"]) c[name] = () => c;
  c.maybeSingle = result;
  c.single = result;
  c.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null });
  for (const name of ["upsert", "update"]) c[name] = (values: Record<string, unknown>) => {
    db.writes.push(values);
    onWrite?.(values);
    db.stored = { ...db.stored, ...values };
    return c;
  };
  c.delete = () => {
    db.stored = null;
    return c;
  };
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) },
    from: (table: string) => table === "profiles"
      ? { select: () => ({ eq: () => ({ single: async () => ({ data: { role: db.role }, error: null }) }) }) }
      : chain(),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => chain() }) }));

const { GET, PUT, DELETE } = await import("./route");
const { POST: testKey } = await import("./test/route");
const put = (body: unknown) => PUT(new Request("http://x/api/teacher/llm-settings", { method: "PUT", body: JSON.stringify(body) }));
const valid = { preset: "groq", api_key: "gsk-abcdefgh-9876", model_smart: "big", model_fast: "small", daily_cap_per_group: 80 };

beforeEach(() => {
  vi.stubEnv("LLM_KEY_SECRET", randomBytes(32).toString("base64"));
  Object.assign(db, { role: "teacher", stored: null, writes: [] });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("/api/teacher/llm-settings", () => {
  it("rejects students", async () => {
    db.role = "student";
    expect((await GET()).status).toBe(403);
    expect((await put(valid)).status).toBe(403);
  });

  it("encrypts the key, stores the preset URL, resets status and returns no key material", async () => {
    const res = await put({ ...valid, base_url: "https://evil.example/v1" });
    expect(res.status).toBe(200);
    const write = db.writes[0];
    expect(write).toMatchObject({ base_url: "https://api.groq.com/openai/v1", status: "unverified", key_last4: "9876", teacher_id: TEACHER });
    expect(JSON.stringify(write)).not.toContain("gsk-abcdefgh");
    expect(write.key_ciphertext).toEqual(expect.any(String));
  });

  it("only accepts allowlisted https hosts for custom endpoints", async () => {
    expect((await put({ ...valid, preset: "custom", base_url: "https://169.254.169.254/v1" })).status).toBe(400);
    expect((await put({ ...valid, preset: "custom", base_url: "http://api.openai.com/v1" })).status).toBe(400);
    vi.stubEnv("LLM_ALLOWED_HOSTS", "llm.school.example");
    expect((await put({ ...valid, preset: "custom", base_url: "https://llm.school.example/v1" })).status).toBe(200);
  });

  it("requires the key again when the host changes, but not for other edits", async () => {
    db.stored = { base_url: "https://api.groq.com/openai/v1" };
    const { api_key: _key, ...withoutKey } = valid;
    void _key;
    expect((await put({ ...withoutKey, daily_cap_per_group: 10 })).status).toBe(200);
    expect(db.writes.at(-1)).not.toHaveProperty("key_ciphertext");
    expect((await put({ ...withoutKey, preset: "openai" })).status).toBe(400);
    db.stored = null;
    expect((await put(withoutKey)).status).toBe(400);
  });

  it("keeps a verified key in use when only the cap changes", async () => {
    const { api_key: _key, ...withoutKey } = valid;
    void _key;
    db.stored = { base_url: "https://api.groq.com/openai/v1", model_smart: "big", model_fast: "small", model_vision: null, status: "ok" };
    await put({ ...withoutKey, daily_cap_per_group: 10 });
    expect(db.writes.at(-1)).not.toHaveProperty("status");
    await put({ ...withoutKey, model_smart: "bigger" });
    expect(db.writes.at(-1)).toMatchObject({ status: "unverified" });
  });

  it("rejects short keys and unknown presets", async () => {
    expect((await put({ ...valid, api_key: "short" })).status).toBe(400);
    expect((await put({ ...valid, preset: "nope" })).status).toBe(400);
  });

  it("fails closed when LLM_KEY_SECRET is missing", async () => {
    vi.stubEnv("LLM_KEY_SECRET", "");
    expect((await put(valid)).status).toBe(503);
    expect(db.writes).toEqual([]);
  });

  it("GET returns presets and DELETE removes the row", async () => {
    const body = await (await GET()).json();
    expect(body.presets.length).toBeGreaterThan(1);
    expect(body.trial_daily_cap).toBe(50);
    db.stored = { base_url: "x" };
    expect((await DELETE()).status).toBe(200);
    expect(db.stored).toBeNull();
  });

  it("the key test reports a wrong SMART model instead of passing on the FAST one", async () => {
    expect((await put(valid)).status).toBe(200);
    const reply = (content: string) => Response.json({ choices: [{ message: { content } }] });
    const answers = (missing: string) => vi.fn(async (_url: string, init: RequestInit) => {
      const { model, response_format } = JSON.parse(String(init.body));
      return model === missing ? new Response(null, { status: 404 }) : reply(response_format ? '{"ok": true}' : "ok");
    });
    vi.stubGlobal("fetch", answers("big"));
    expect(await (await testKey()).json()).toMatchObject({ ok: false });
    vi.stubGlobal("fetch", answers("none"));
    expect(await (await testKey()).json()).toMatchObject({ ok: true });
  });
});
