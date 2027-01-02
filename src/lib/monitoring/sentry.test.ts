import { afterEach, describe, expect, it, vi } from "vitest";
import { captureException, isSentryEnabled, parseSentryDsn, sanitizeTags } from "./sentry";

describe("sentry monitoring stub", () => {
  const origDsn = process.env.SENTRY_DSN;
  const origPublicDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

  afterEach(() => {
    if (origDsn === undefined) delete process.env.SENTRY_DSN;
    else process.env.SENTRY_DSN = origDsn;
    if (origPublicDsn === undefined) delete process.env.NEXT_PUBLIC_SENTRY_DSN;
    else process.env.NEXT_PUBLIC_SENTRY_DSN = origPublicDsn;
    vi.restoreAllMocks();
  });

  it("parses valid Sentry DSNs and rejects invalid ones", () => {
    expect(parseSentryDsn("https://abc123@o123.ingest.sentry.io/456789")).toEqual({
      publicKey: "abc123",
      endpoint: "https://o123.ingest.sentry.io/api/456789/envelope/",
    });
    expect(parseSentryDsn("")).toBeNull();
    expect(parseSentryDsn("not-a-url")).toBeNull();
    expect(parseSentryDsn("https://o123.ingest.sentry.io/456789")).toBeNull();
  });

  it("is a strict no-op when DSN is unset", async () => {
    delete process.env.SENTRY_DSN;
    delete process.env.NEXT_PUBLIC_SENTRY_DSN;
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(isSentryEnabled()).toBe(false);
    expect(await captureException(new Error("boom"))).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("scrubs sensitive keys from tags", () => {
    expect(sanitizeTags({ route: "/api/chat", api_key: "sk-123", student_answer: "secret" })).toEqual({
      route: "/api/chat",
      api_key: "[REDACTED]",
      student_answer: "[REDACTED]",
    });
  });

  it("posts an envelope when SENTRY_DSN is configured", async () => {
    process.env.SENTRY_DSN = "https://pub123@o1.ingest.sentry.io/42";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("", { status: 200 }));
    expect(isSentryEnabled()).toBe(true);
    expect(await captureException(new Error("db timeout"), { route: "/api/health" })).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[0]).toBe("https://o1.ingest.sentry.io/api/42/envelope/");
  });

  it("gives up on a Sentry that never answers", async () => {
    process.env.SENTRY_DSN = "https://pub123@o1.ingest.sentry.io/42";
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) =>
      init?.signal?.aborted ? Promise.reject(init.signal.reason) : new Promise(() => {}));
    expect(await captureException(new Error("boom"))).toBe(false);
    expect(timeout).toHaveBeenCalledWith(1500);
  });
});
