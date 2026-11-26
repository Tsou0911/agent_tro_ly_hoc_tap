import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));
vi.mock("../api", () => ({
  HttpError: class HttpError extends Error {
    constructor(readonly status: number, message: string, readonly code?: string) {
      super(message);
    }
  },
}));

const { complete, completeJson } = await import("./client");

const ok = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
const status = (code: number) => new Response("{}", { status: code });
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
afterEach(() => vi.unstubAllGlobals());

const modelOf = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string).model as string;

describe("llm client", () => {
  it("posts to /chat/completions with bearer auth and returns content", async () => {
    fetchMock.mockResolvedValueOnce(ok(" hello "));
    await expect(complete("FAST", msgs)).resolves.toBe("hello");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://llm.test/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer k");
    expect(modelOf(fetchMock.mock.calls[0])).toBe("fast-a");
  });

  it("falls back to the next model on 429", async () => {
    fetchMock.mockResolvedValueOnce(status(429)).mockResolvedValueOnce(ok("from b"));
    await expect(complete("SMART", msgs)).resolves.toBe("from b");
    expect(fetchMock.mock.calls.map(modelOf)).toEqual(["smart-a", "smart-b"]);
  });

  it("retries the same model once on 5xx and network errors", async () => {
    fetchMock.mockResolvedValueOnce(status(500)).mockResolvedValueOnce(ok("ok"));
    await expect(complete("FAST", msgs)).resolves.toBe("ok");
    expect(fetchMock.mock.calls.map(modelOf)).toEqual(["fast-a", "fast-a"]);

    fetchMock.mockReset();
    fetchMock.mockRejectedValueOnce(new TypeError("net")).mockRejectedValueOnce(new TypeError("net"));
    await expect(complete("FAST", msgs)).rejects.toMatchObject({ status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws 503 when every model is busy", async () => {
    fetchMock.mockResolvedValue(status(429));
    await expect(complete("SMART", msgs)).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("completeJson validates with zod and retries once before failing", async () => {
    const schema = z.object({ n: z.number() });
    fetchMock.mockResolvedValueOnce(ok("not json")).mockResolvedValueOnce(ok('{"n":1}'));
    await expect(completeJson("FAST", msgs, schema)).resolves.toEqual({ n: 1 });
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string).response_format).toEqual({ type: "json_object" });

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(ok('{"n":"x"}')).mockResolvedValueOnce(ok("nope")).mockResolvedValueOnce(ok('{"n":2}'));
    await expect(completeJson("FAST", msgs, schema)).rejects.toMatchObject({ status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
