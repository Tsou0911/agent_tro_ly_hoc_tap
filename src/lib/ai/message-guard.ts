import { createHash } from "node:crypto";
import { HttpError } from "../api";
import { vi } from "../i18n/vi";
import { isJunk } from "./guardrails";

export const MIN_GAP_MS = 2_000;
export const DUPLICATE_MS = 45_000;
export const MAX_STRIKES = 3;
export const STRIKE_WINDOW_MS = 10 * 60_000;
export const PAUSE_MS = 5 * 60_000;
const MAX_KEYS = 10_000;

type State = { lastAt: number; sent: Map<string, number>; strikes: number; firstStrikeAt: number; pausedUntil: number };

// shortcut: in-memory per server instance, so a restart or another instance forgets strikes; move to Postgres if logs show abuse.
const states = new Map<string, State>();

/** The key's state, moved to the end so the least recently used key is the one evicted. */
function touch(key: string): State {
  const state = states.get(key) ?? { lastAt: 0, sent: new Map(), strikes: 0, firstStrikeAt: 0, pausedUntil: 0 };
  states.delete(key);
  if (states.size >= MAX_KEYS) states.delete(states.keys().next().value!);
  states.set(key, state);
  return state;
}

/** One violation. The third within the window pauses the key; the message that caused it still gets its normal reply. */
export function strike(key: string, now = Date.now()): void {
  const state = touch(key);
  if (state.strikes === 0 || now - state.firstStrikeAt > STRIKE_WINDOW_MS) {
    state.strikes = 0;
    state.firstStrikeAt = now;
  }
  state.strikes += 1;
  if (state.strikes >= MAX_STRIKES) {
    state.strikes = 0;
    state.pausedUntil = now + PAUSE_MS;
  }
}

export function clearStrikes(key: string): void {
  const state = states.get(key);
  if (state) state.strikes = 0;
}

/**
 * Throws an HttpError for a message that must not reach the LLM. `scope` tells equal texts in different contexts apart.
 * Call release() when the request fails, so the student can send the same message again at once.
 */
export function guardMessage(key: string, text: string, opts: { scope?: string; now?: number } = {}): { release(): void } {
  const now = opts.now ?? Date.now();
  const state = touch(key);
  if (now < state.pausedUntil) {
    throw new HttpError(429, vi.guard.paused(Math.ceil((state.pausedUntil - now) / 60_000)), "CHAT_PAUSED");
  }
  if (now - state.lastAt < MIN_GAP_MS) throw new HttpError(429, vi.guard.cooldown, "MESSAGE_COOLDOWN");
  state.lastAt = now;
  if (isJunk(text)) {
    strike(key, now);
    throw new HttpError(400, vi.guard.junk, "MESSAGE_JUNK");
  }
  // Case and punctuation stay: fixing "das buch" to "das Buch" is a new answer. Only a hash is kept, never the text.
  const content = text.normalize("NFC").replace(/\s+/gu, " ").trim();
  const hash = createHash("sha256").update(JSON.stringify([opts.scope ?? "", content])).digest("base64");
  for (const [sent, at] of state.sent) if (now - at >= DUPLICATE_MS) state.sent.delete(sent);
  if (state.sent.has(hash)) {
    strike(key, now);
    throw new HttpError(409, vi.guard.duplicate, "MESSAGE_DUPLICATE");
  }
  state.sent.set(hash, now);
  return {
    release() {
      if (state.lastAt === now) state.lastAt = 0;
      if (state.sent.get(hash) === now) state.sent.delete(hash);
    },
  };
}

/** Test-only helper to forget every key. */
export function resetMessageGuard(): void {
  states.clear();
}
