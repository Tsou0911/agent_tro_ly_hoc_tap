import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const adminRpcMock = vi.fn().mockResolvedValue({ data: null, error: null });
vi.mock("server-only", () => ({}));
vi.mock("../supabase/admin", () => ({
  createAdminClient: () => ({ rpc: (...args: unknown[]) => adminRpcMock(...args) }),
}));
vi.mock("../api", () => ({
  HttpError: class HttpError extends Error {
    constructor(readonly status: number, message: string, readonly code?: string) {
      super(message);
    }
  },
}));

const { complete, completeJson, embed, envLlmConfig, LlmProviderError, LlmUnavailableError, MAX_REASONING_REPLY_TOKENS, MAX_REPLY_TOKENS, maxReplyTokensFor, transcribe } = await import("./client");
type LlmConfig = ReturnType<typeof envLlmConfig>;

const ok = (content: string, usage?: object) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }], ...(usage && { usage }) }), { status: 200 });
const status = (code: number, body = "{}") => new Response(body, { status: code });
const msgs = [{ role: "user" as const, content: "hi" }];

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  process.env.LLM_MODEL = "smart-a,smart-b";
  process.env.LLM_MODEL_FAST = "fast-a";
  process.env.LLM_BASE_URL = "http://llm.test/v1/";
  process.env.LLM_API_KEY = "k";
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const modelOf = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string).model as string;
const teacher = (overrides: Partial<LlmConfig> = {}): LlmConfig => ({
  source: "teacher",
  baseUrl: "https://teacher.example/v1/",
  apiKey: "sk-secret-123",
  models: { smart: ["t-smart"], fast: ["t-fast"], vision: ["t-vision"] },
  ...overrides,
});

describe("envLlmConfig", () => {
  it("reads env at call time (AC9)", () => {
    expect(envLlmConfig()).toEqual({
      source: "trial",
      baseUrl: "http://llm.test/v1/",
      apiKey: "k",
      models: { smart: ["smart-a", "smart-b"], fast: ["fast-a"], vision: ["smart-a", "smart-b"] },
      backups: [],
    });
    process.env.LLM_MODEL_FAST = " x , ,y ";
    expect(envLlmConfig().models.fast).toEqual(["x", "y"]);
  });
});

describe("backup providers", () => {
  beforeEach(() => {
    vi.stubEnv("LLM_BACKUP_GEMINI_KEY", "gem-key");
    vi.stubEnv("LLM_BACKUP_GEMINI_MODEL", "gem-a");
    vi.stubEnv("LLM_BACKUP_GROQ_KEY", "groq-key");
    vi.stubEnv("LLM_BACKUP_GROQ_MODEL", "groq-a");
    vi.stubEnv("LLM_BACKUP_LIQUID_KEY", "");
    vi.stubEnv("LLM_BACKUP_LIQUID_MODEL", "liquid-a");
  });

  it("moves to the next provider with its own key and still counts usage; a provider without a key is skipped", async () => {
    expect(envLlmConfig().backups).toHaveLength(2);
    const onUsage = vi.fn();
    fetchMock.mockResolvedValueOnce(status(429)).mockResolvedValueOnce(status(401)).mockResolvedValueOnce(ok("from groq"));
    await expect(complete({ ...envLlmConfig(), onUsage }, "FAST", msgs)).resolves.toBe("from groq");
    const [url, init] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(init.headers).toMatchObject({ Authorization: "Bearer groq-key" });
    expect(onUsage).toHaveBeenCalledWith(expect.objectContaining({ source: "trial", model: "groq-a" }));
  });

  it("reaches the backup within the tutor's budget of 2 calls when the main provider is down", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("net")).mockRejectedValueOnce(new TypeError("net")).mockResolvedValueOnce(ok("from gemini"));
    const config = { ...envLlmConfig(), budget: { maxCalls: 2, used: 0 } };
    await expect(complete(config, "FAST", msgs)).resolves.toBe("from gemini");
    expect(config.budget.used).toBe(1);
  });

  it("a main provider that hangs leaves time for the backup inside a 25 s turn", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation((url: string, init: RequestInit) => url.startsWith("http://llm.test")
        ? new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted"))))
        : Promise.resolve(ok("from backup")));
      const config = { ...envLlmConfig(), backups: [teacher({ source: "trial" })], deadlineAt: Date.now() + 25_000, budget: { maxCalls: 2, used: 0 } };
      const reply = complete(config, "SMART", msgs);
      await vi.advanceTimersByTimeAsync(13_000);
      await expect(reply).resolves.toBe("from backup");
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not cut a slow main provider in half when little time is left", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation((_url: string, init: RequestInit) => new Promise((resolve, reject) => {
        setTimeout(() => resolve(ok("main")), 5_000);
        init.signal!.addEventListener("abort", () => reject(new Error("aborted")));
      }));
      const reply = complete({ ...envLlmConfig(), backups: [teacher({ source: "trial" })], deadlineAt: Date.now() + 8_000 }, "SMART", msgs);
      await vi.advanceTimersByTimeAsync(5_000);
      await expect(reply).resolves.toBe("main");
    } finally {
      vi.useRealTimers();
    }
  });

  it("knows a wrong Gemini key, which is answered with 400, from a refused input", async () => {
    fetchMock.mockResolvedValueOnce(status(400, '[{ "error": { "code": 400, "message": "Please pass a valid API key", "status": "INVALID_ARGUMENT" } }]'));
    await expect(complete(teacher(), "FAST", msgs)).rejects.toMatchObject({ failure: "invalid_key" });
    fetchMock.mockResolvedValueOnce(status(400, '{"error":{"message":"API key expired. Please renew the API key."}}'));
    await expect(complete(teacher(), "FAST", msgs)).rejects.toMatchObject({ failure: "invalid_key" });
    fetchMock.mockResolvedValueOnce(status(400, '{"error":{"message":"Failed to validate JSON","failed_generation":"\\"message\\": \\"API key not valid"}}'));
    await expect(complete(teacher(), "FAST", msgs)).rejects.toMatchObject({ failure: "failed" });
  });

  it("skips a model the provider no longer has", async () => {
    fetchMock.mockResolvedValueOnce(status(404)).mockResolvedValueOnce(ok("b"));
    await expect(complete(envLlmConfig(), "SMART", msgs)).resolves.toBe("b");
    expect(fetchMock.mock.calls.map(modelOf)).toEqual(["smart-a", "smart-b"]);
    fetchMock.mockReset().mockImplementation(async () => status(404));
    await expect(complete(envLlmConfig(), "SMART", msgs)).rejects.toMatchObject({ failure: "failed" });
  });

  it("does not call a backup while the main provider works, and reports the main error when all fail", async () => {
    fetchMock.mockResolvedValueOnce(ok("main"));
    await expect(complete(envLlmConfig(), "FAST", msgs)).resolves.toBe("main");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockImplementation(async (url: string) => status(url.startsWith("http://llm.test") ? 429 : 400));
    await expect(complete(envLlmConfig(), "FAST", msgs)).rejects.toMatchObject({ status: 503 });
  });
});

describe("llm client — existing behaviour (AC4)", () => {
  it("posts to /chat/completions with bearer auth and returns content", async () => {
    fetchMock.mockResolvedValueOnce(ok(" hello "));
    await expect(complete(envLlmConfig(), "FAST", msgs)).resolves.toBe("hello");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://llm.test/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer k");
    expect(modelOf(fetchMock.mock.calls[0])).toBe("fast-a");
  });

  it("falls back to the next model on 429", async () => {
    fetchMock.mockResolvedValueOnce(status(429)).mockResolvedValueOnce(ok("from b"));
    await expect(complete(envLlmConfig(), "SMART", msgs)).resolves.toBe("from b");
    expect(fetchMock.mock.calls.map(modelOf)).toEqual(["smart-a", "smart-b"]);
  });

  it("retries the same model once on 5xx and network errors", async () => {
    fetchMock.mockResolvedValueOnce(status(500)).mockResolvedValueOnce(ok("ok"));
    await expect(complete(envLlmConfig(), "FAST", msgs)).resolves.toBe("ok");
    expect(fetchMock.mock.calls.map(modelOf)).toEqual(["fast-a", "fast-a"]);

    fetchMock.mockReset();
    fetchMock.mockRejectedValueOnce(new TypeError("net")).mockRejectedValueOnce(new TypeError("net"));
    await expect(complete(envLlmConfig(), "FAST", msgs)).rejects.toMatchObject({ status: 503, failure: "failed" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([[404, "failed"], [400, "failed"], [500, "failed"], [429, "busy"], [503, "busy"]])("%i on every try is an outage, not a key error", async (code, failure) => {
    fetchMock.mockImplementation(async () => status(code));
    const error = await complete(teacher(), "FAST", msgs).catch(e => e);
    expect(error).toBeInstanceOf(LlmUnavailableError);
    expect(error).not.toBeInstanceOf(LlmProviderError);
    expect(error).toMatchObject({ status: 503, failure });
  });

  it("an empty or unreadable reply is a bad answer (502), not an outage", async () => {
    fetchMock.mockImplementation(async () => ok(" "));
    expect(await complete(teacher(), "FAST", msgs).catch(e => e)).not.toBeInstanceOf(LlmUnavailableError);
    fetchMock.mockImplementation(async () => ok("not json"));
    const error = await completeJson(teacher(), "FAST", msgs, z.object({})).catch(e => e);
    expect(error).not.toBeInstanceOf(LlmUnavailableError);
    expect(error).toMatchObject({ status: 502 });
  });

  it("throws 503 when every model is busy", async () => {
    fetchMock.mockImplementation(async () => status(429));
    await expect(complete(envLlmConfig(), "SMART", msgs)).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("throws 422 OCR_REQUIRED when no vision model is configured", async () => {
    const cfg = teacher({ models: { smart: ["s"], fast: ["f"], vision: [] } });
    await expect(complete(cfg, "VISION", msgs)).rejects.toMatchObject({ status: 422, code: "OCR_REQUIRED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([404, 500, 429, 503])("a vision outage (%i) asks the browser for OCR", async (code) => {
    fetchMock.mockImplementation(async () => status(code));
    const error = await complete(teacher(), "VISION", msgs).catch(e => e);
    expect(error).toBeInstanceOf(LlmUnavailableError);
    expect(error).toMatchObject({ status: 422, code: "OCR_REQUIRED" });
  });

  it("completeJson validates with zod and retries once before failing", async () => {
    const schema = z.object({ n: z.number() });
    fetchMock.mockResolvedValueOnce(ok("not json")).mockResolvedValueOnce(ok('{"n":1}'));
    await expect(completeJson(envLlmConfig(), "FAST", msgs, schema)).resolves.toEqual({ n: 1 });
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).response_format).toEqual({ type: "json_object" });

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(ok('```json\n{"n":3}\n```'));
    await expect(completeJson(envLlmConfig(), "FAST", msgs, schema)).resolves.toEqual({ n: 3 });
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).stream).toBe(false);

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(ok('{"n":"x"}')).mockResolvedValueOnce(ok("nope")).mockResolvedValueOnce(ok('{"n":2}'));
    await expect(completeJson(envLlmConfig(), "FAST", msgs, schema)).rejects.toMatchObject({ status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("llm client — per-call config (C-12)", () => {
  it("uses the given config instead of env (AC1) and refuses redirects (AC7)", async () => {
    fetchMock.mockResolvedValueOnce(ok("hi"));
    await complete(teacher(), "SMART", msgs);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://teacher.example/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-secret-123");
    expect(modelOf(fetchMock.mock.calls[0])).toBe("t-smart");
    expect(init.redirect).toBe("error");
  });

  it("SMART chain is smart then fast, without duplicates", async () => {
    fetchMock.mockImplementation(async () => status(503));
    const cfg = teacher({ models: { smart: ["a", "b"], fast: ["b", "c"], vision: [] } });
    await expect(complete(cfg, "SMART", msgs)).rejects.toMatchObject({ status: 503 });
    expect(fetchMock.mock.calls.map(modelOf)).toEqual(["a", "b", "c"]);
  });

  it.each([
    [401, "invalid_key", "LLM_KEY_INVALID"],
    [403, "rejected", "LLM_REJECTED"],
  ])("%i throws %s after one fetch (AC2)", async (code, failure, errorCode) => {
    fetchMock.mockResolvedValue(status(code));
    const cfg = teacher({ models: { smart: ["a", "b"], fast: [], vision: [] } });
    const error = await complete(cfg, "SMART", msgs).catch(e => e);
    expect(error).toBeInstanceOf(LlmProviderError);
    expect(error).toMatchObject({ failure, source: "teacher", status: 503, code: errorCode });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["402", () => status(402)],
    ["429 code", () => status(429, '{"error":{"code":"insufficient_quota"}}')],
    ["429 type", () => status(429, '{"error":{"type":"insufficient_quota","code":null}}')],
  ])("%s throws quota_exhausted after one fetch (AC3)", async (_label, make) => {
    fetchMock.mockImplementation(async () => make());
    const cfg = teacher({ source: "trial", models: { smart: ["a", "b"], fast: [], vision: [] } });
    await expect(complete(cfg, "SMART", msgs)).rejects.toMatchObject({
      failure: "quota_exhausted", source: "trial", status: 503, code: "LLM_QUOTA_EXHAUSTED",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("429 with another or non-JSON body moves to the next model (AC3)", async () => {
    fetchMock
      .mockResolvedValueOnce(status(429, '{"error":{"code":"rate_limit_exceeded"}}'))
      .mockResolvedValueOnce(status(429, "<html>slow down</html>"))
      .mockResolvedValueOnce(ok("third"));
    const cfg = teacher({ models: { smart: ["a", "b", "c"], fast: [], vision: [] } });
    await expect(complete(cfg, "SMART", msgs)).resolves.toBe("third");
    expect(fetchMock.mock.calls.map(modelOf)).toEqual(["a", "b", "c"]);
  });

  it("reports usage, defaults to 0/0 and swallows hook errors (AC5)", async () => {
    const onUsage = vi.fn();
    fetchMock.mockResolvedValueOnce(ok("a", { prompt_tokens: 12, completion_tokens: 5 })).mockResolvedValueOnce(ok("b"));
    await complete(teacher({ onUsage }), "FAST", msgs);
    await complete(teacher({ onUsage }), "FAST", msgs);
    expect(onUsage.mock.calls.map(c => c[0])).toEqual([
      { source: "teacher", model: "t-fast", promptTokens: 12, completionTokens: 5 },
      { source: "teacher", model: "t-fast", promptTokens: 0, completionTokens: 0 },
    ]);

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockResolvedValueOnce(ok("still fine", { prompt_tokens: 1 }));
    const failing = vi.fn(async () => { throw new Error("db down"); });
    await expect(complete(teacher({ onUsage: failing }), "FAST", msgs)).resolves.toBe("still fine");
    expect(failing).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("llm usage hook failed");
    warn.mockRestore();
  });

  it("completeJson reports usage for both attempts (AC5)", async () => {
    const onUsage = vi.fn();
    fetchMock
      .mockResolvedValueOnce(ok("not json", { prompt_tokens: 3, completion_tokens: 1 }))
      .mockResolvedValueOnce(ok('{"n":1}', { prompt_tokens: 4, completion_tokens: 2 }));
    await completeJson(teacher({ onUsage }), "FAST", msgs, z.object({ n: z.number() }));
    expect(onUsage).toHaveBeenCalledTimes(2);
    expect(onUsage.mock.calls[1][0]).toMatchObject({ promptTokens: 4, completionTokens: 2 });
  });

  it("never leaks apiKey or baseUrl in error messages (AC6)", async () => {
    const cfg = teacher({ models: { smart: ["a"], fast: [], vision: [] } });
    const scenarios = [
      () => status(401), () => status(402), () => status(400), () => status(503),
      () => status(200, "garbage"),
    ];
    for (const make of scenarios) {
      fetchMock.mockReset();
      fetchMock.mockImplementation(async () => make());
      const error = (await complete(cfg, "SMART", msgs).catch(e => e)) as Error & { code?: string };
      const text = `${error.message} ${error.code ?? ""}`;
      expect(text).not.toContain("sk-secret-123");
      expect(text).not.toContain("teacher.example");
    }
  });
});

describe("embed (P1-01)", () => {
  const vec = (x: number) => Array.from({ length: 768 }, (_, i) => (i === 0 ? x : 0));
  const body = (rows: { index: number; embedding: number[] }[]) => new Response(JSON.stringify({ data: rows }), { status: 200 });
  afterEach(() => {
    delete process.env.LLM_MODEL_EMBED;
  });

  it("is off without LLM_MODEL_EMBED", async () => {
    expect(await embed(["a"])).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks for 768 dimensions and returns vectors in input order", async () => {
    process.env.LLM_MODEL_EMBED = "emb";
    fetchMock.mockResolvedValueOnce(body([{ index: 1, embedding: vec(2) }, { index: 0, embedding: vec(1) }]));
    expect((await embed(["a", "b"]))?.map((v) => v[0])).toEqual([1, 2]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://llm.test/v1/embeddings");
    expect(JSON.parse(init.body)).toEqual({ model: "emb", input: ["a", "b"], dimensions: 768 });
  });

  it("returns null instead of throwing on HTTP errors, wrong sizes or network failures", async () => {
    process.env.LLM_MODEL_EMBED = "emb";
    fetchMock.mockResolvedValueOnce(status(401));
    expect(await embed(["a"])).toBeNull();
    fetchMock.mockResolvedValueOnce(body([{ index: 0, embedding: [1, 2, 3] }]));
    expect(await embed(["a"])).toBeNull();
    fetchMock.mockResolvedValueOnce(body([]));
    expect(await embed(["a"])).toBeNull();
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await embed(["a"])).toBeNull();
  });
});

describe("deadlineAt (audit M3)", () => {
  it("starts no provider call once the route deadline has passed", async () => {
    await expect(complete({ ...envLlmConfig(), deadlineAt: Date.now() - 1 }, "SMART", msgs)).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("transcribe (M6-04)", () => {
  afterEach(() => { delete process.env.LLM_MODEL_STT; });
  const audio = new Blob([new Uint8Array([1, 2])], { type: "audio/mpeg" });

  it("does nothing without LLM_MODEL_STT", async () => {
    expect(await transcribe(audio, "a.mp3")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts multipart verbose_json to /audio/transcriptions with the platform key and maps segments to ms", async () => {
    process.env.LLM_MODEL_STT = "whisper-1";
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      duration: 6.6, segments: [{ start: 0, end: 2.5, text: " Hello. " }, { start: 2.5, end: 2.4, text: "World" }, { start: 3, end: 4, text: " " }],
    })));
    expect(await transcribe(audio, "a.mp3")).toEqual({
      segments: [{ start_ms: 0, end_ms: 2500, text: "Hello." }, { start_ms: 2500, end_ms: 2500, text: "World" }],
      durationSeconds: 7,
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://llm.test/v1/audio/transcriptions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer k");
    const form = init.body as FormData;
    expect([form.get("model"), form.get("response_format")]).toEqual(["whisper-1", "verbose_json"]);
  });

  it("returns null on an HTTP error or a wrong shape", async () => {
    process.env.LLM_MODEL_STT = "whisper-1";
    fetchMock.mockResolvedValueOnce(status(500)).mockResolvedValueOnce(new Response(JSON.stringify({ text: "no segments" })));
    expect(await transcribe(audio, "a.mp3")).toBeNull();
    expect(await transcribe(audio, "a.mp3")).toBeNull();
  });

  it("sends the audio in a chat message when the provider has no /audio/transcriptions", async () => {
    process.env.LLM_MODEL_STT = "gemini-x";
    fetchMock.mockResolvedValueOnce(status(404)).mockResolvedValueOnce(ok('```json\n{"segments":[{"start":0,"end":2.5,"text":"Hello."}]}\n```'));
    expect(await transcribe(audio, "a.MP3")).toEqual({ segments: [{ start_ms: 0, end_ms: 2500, text: "Hello." }], durationSeconds: null });
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(url).toBe("http://llm.test/v1/chat/completions");
    expect(body.model).toBe("gemini-x");
    expect(body.messages[1].content).toEqual([{ type: "input_audio", input_audio: { data: "AQI=", format: "mp3" } }]);
  });

  it("refuses a chat transcript that runs past the end of the file", async () => {
    process.env.LLM_MODEL_STT = "gemini-x";
    const wav = Buffer.alloc(44 + 10 * 32000); // 10 s
    wav.write("RIFF", 0, "latin1"); wav.write("WAVEfmt ", 8, "latin1"); wav.writeUInt32LE(16, 16); wav.writeUInt32LE(32000, 28);
    wav.write("data", 36, "latin1"); wav.writeUInt32LE(10 * 32000, 40);
    const upTo = (end: number) => {
      fetchMock.mockResolvedValueOnce(status(404)).mockResolvedValueOnce(ok(JSON.stringify({ segments: [{ start: 0, end, text: "Hello." }] })));
      return transcribe(new Blob([wav]), "a.wav");
    };
    expect(await upTo(12)).not.toBeNull();
    expect(await upTo(13)).toBeNull();
  });

  it("returns null when the chat way fails too", async () => {
    process.env.LLM_MODEL_STT = "gemini-x";
    fetchMock.mockImplementation(async (url: string) => (url.endsWith("/transcriptions") ? status(404) : status(429)));
    expect(await transcribe(audio, "a.mp3")).toBeNull();
  });

  it("meters stt_calls and stt_seconds via add_stt_usage RPC when groupId is provided", async () => {
    adminRpcMock.mockClear();
    process.env.LLM_MODEL_STT = "whisper-1";
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      duration: 14.4,
      segments: [{ start: 0, end: 14.4, text: "Test audio" }],
    })));
    const result = await transcribe(audio, "a.mp3", { groupId: "group-stt-1" });
    expect(result?.durationSeconds).toBe(14);
    expect(adminRpcMock).toHaveBeenCalledWith("add_stt_usage", { p_group_id: "group-stt-1", p_seconds: 14 });
  });
});

describe("Phase B cost controls (max_tokens + per-turn call budget)", () => {
  it("caps non-reasoning models at 1200 tokens and keeps 3000 for reasoning models", () => {
    expect(MAX_REPLY_TOKENS).toBe(1200);
    expect(MAX_REASONING_REPLY_TOKENS).toBe(3000);
    expect(maxReplyTokensFor("gemini-2.5-flash")).toBe(1200);
    expect(maxReplyTokensFor("openai/gpt-oss-120b")).toBe(3000);
    expect(maxReplyTokensFor("deepseek-r1")).toBe(3000);
  });

  it("an own budget used up before the provider was asked is not an outage; one used up by its failures is", async () => {
    const spent = await complete(teacher({ budget: { maxCalls: 2, used: 2 } }), "SMART", msgs).catch(e => e);
    expect(spent).toMatchObject({ status: 503 });
    expect(spent).not.toBeInstanceOf(LlmUnavailableError);
    expect(fetchMock).not.toHaveBeenCalled();
    for (const [code, failure] of [[429, "busy"], [500, "failed"]] as const) {
      fetchMock.mockImplementation(async () => status(code));
      const error = await complete(teacher({ budget: { maxCalls: 2, used: 1 } }), "SMART", msgs).catch(e => e);
      expect(error).toBeInstanceOf(LlmUnavailableError);
      expect(error).toMatchObject({ failure });
    }
  });

  it("gives the JSON retry more room, so a reply cut off at the cap is not cut off again", async () => {
    fetchMock.mockResolvedValueOnce(ok('{"a":')).mockResolvedValueOnce(ok('{"a":1}'));
    await expect(completeJson(envLlmConfig(), "SMART", msgs, z.object({ a: z.number() }))).resolves.toEqual({ a: 1 });
    expect(fetchMock.mock.calls.map((call) => JSON.parse((call[1] as RequestInit).body as string).max_tokens)).toEqual([MAX_REPLY_TOKENS, MAX_REASONING_REPLY_TOKENS]);
  });

  it("enforces hard <= 2 provider calls per turn even when completeJson retries", async () => {
    fetchMock.mockResolvedValueOnce(ok("not json")).mockResolvedValueOnce(ok("still not json")).mockResolvedValueOnce(ok('{"a":1}'));
    const budgeted = { ...envLlmConfig(), budget: { maxCalls: 2, used: 0 } };
    await expect(completeJson(budgeted, "SMART", msgs, z.object({ a: z.number() }))).rejects.toMatchObject({ status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(budgeted.budget.used).toBe(2);
  });

  it("a call refused with 429 leaves its place in the budget to the next model", async () => {
    fetchMock.mockResolvedValueOnce(status(429)).mockResolvedValueOnce(ok("hi"));
    const config = teacher({ models: { smart: ["a", "b"], fast: [], vision: [] }, budget: { maxCalls: 1, used: 0 } });
    await expect(complete(config, "SMART", msgs)).resolves.toBe("hi");
    expect(config.budget!.used).toBe(1);
  });
});
