import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/i18n/vi", () => import("./i18n/vi"));

import { HttpError } from "./api";
import { enforceRateLimit, resetRateLimits } from "./rate-limit";

describe("enforceRateLimit", () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it("allows up to the default limit of 20 requests and throws 429 on the 21st", () => {
    const baseTime = 1_000_000;
    for (let i = 0; i < 20; i += 1) {
      expect(() => enforceRateLimit("chat:user-1", { now: baseTime + i })).not.toThrow();
    }

    let caught: unknown;
    try {
      enforceRateLimit("chat:user-1", { now: baseTime + 20 });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(HttpError);
    expect((caught as HttpError).status).toBe(429);
  });

  it("slides the window as older timestamps expire", () => {
    const start = 2_000_000;
    for (let i = 0; i < 20; i += 1) {
      enforceRateLimit("practice:user-1", { now: start + i * 1_000 });
    }

    // At start + 59_999, the first request (at start) is still inside the 60s window.
    expect(() => enforceRateLimit("practice:user-1", { now: start + 59_999 })).toThrow(HttpError);

    // At start + 60_000, the first request expires, freeing 1 slot.
    expect(() => enforceRateLimit("practice:user-1", { now: start + 60_000 })).not.toThrow();

    // Immediately requesting again at start + 60_000 fails because the 2nd..20th + new request = 20.
    expect(() => enforceRateLimit("practice:user-1", { now: start + 60_000 })).toThrow(HttpError);
  });

  it("isolates rate limits across keys", () => {
    const now = 3_000_000;
    for (let i = 0; i < 20; i += 1) {
      enforceRateLimit("chat:user-a", { now });
    }
    expect(() => enforceRateLimit("chat:user-a", { now })).toThrow(HttpError);
    expect(() => enforceRateLimit("chat:user-b", { now })).not.toThrow();
    expect(() => enforceRateLimit("practice:user-a", { now })).not.toThrow();
  });

  it("respects custom limit and windowMs options", () => {
    const now = 4_000_000;
    enforceRateLimit("custom:1", { limit: 2, windowMs: 500, now });
    enforceRateLimit("custom:1", { limit: 2, windowMs: 500, now: now + 100 });
    expect(() => enforceRateLimit("custom:1", { limit: 2, windowMs: 500, now: now + 200 })).toThrow(HttpError);
    expect(() => enforceRateLimit("custom:1", { limit: 2, windowMs: 500, now: now + 500 })).not.toThrow();
  });
});
