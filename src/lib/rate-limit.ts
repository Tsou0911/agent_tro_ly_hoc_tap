import { HttpError } from "./api";
import { vi } from "./i18n/vi";

// In-memory limits are per server instance (acceptable on free tier).
const DEFAULT_LIMIT = 20;
const DEFAULT_WINDOW_MS = 60_000;
const MAX_ENTRIES = 10_000;

const windows = new Map<string, number[]>();

export interface RateLimitOptions {
  limit?: number;
  windowMs?: number;
  now?: number;
}

function evictIfFull(now: number, retentionMs: number) {
  if (windows.size < MAX_ENTRIES) return;
  const staleCutoff = now - retentionMs;
  for (const [entryKey, timestamps] of windows) {
    const kept = timestamps.filter((ts) => ts > staleCutoff);
    if (kept.length === 0) {
      windows.delete(entryKey);
    } else if (kept.length !== timestamps.length) {
      windows.set(entryKey, kept);
    }
  }
  while (windows.size >= MAX_ENTRIES) {
    const oldestKey = windows.keys().next().value;
    if (oldestKey === undefined) break;
    windows.delete(oldestKey);
  }
}

export function enforceRateLimit(key: string, opts?: RateLimitOptions) {
  const limit = opts?.limit ?? DEFAULT_LIMIT;
  const windowMs = opts?.windowMs ?? DEFAULT_WINDOW_MS;
  const now = opts?.now ?? Date.now();
  const cutoff = now - windowMs;

  const existing = windows.get(key);
  const active = existing ? existing.filter((ts) => ts > cutoff) : [];

  if (active.length >= limit) {
    if (active.length === 0) {
      windows.delete(key);
    } else {
      windows.delete(key);
      windows.set(key, active);
    }
    throw new HttpError(429, vi.api.rateLimited);
  }

  if (!existing) {
    evictIfFull(now, Math.max(windowMs, DEFAULT_WINDOW_MS));
  }

  active.push(now);
  windows.delete(key);
  windows.set(key, active);
}

/** Test-only helper to clear all in-memory rate-limit buckets. */
export function resetRateLimits() {
  windows.clear();
}
