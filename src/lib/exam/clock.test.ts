import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { autoAction, clockDrift, clockJumped, clockOffset, restoreStep, RETRY_MS, secondsLeft, serverNow, syncDue } from "./clock";

const SERVER = "2026-12-23T08:00:00.000Z";
const DEADLINE = Date.parse(SERVER) + 45 * 60_000;
const HOUR = 3_600_000;

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date", "performance"] }); });
afterEach(() => { vi.useRealTimers(); });

describe("exam clock (AUD-01)", () => {
  it.each([["1 h fast", HOUR], ["1 h slow", -HOUR], ["right", 0]])("device clock %s: 45 min left, zero only at the deadline", (_, skew) => {
    vi.setSystemTime(Date.parse(SERVER) + skew);
    const offset = clockOffset(SERVER);
    expect(secondsLeft(DEADLINE, serverNow(offset))).toBe(45 * 60);
    vi.advanceTimersByTime(45 * 60_000 - 1000);
    expect(secondsLeft(DEADLINE, serverNow(offset))).toBe(1);
    vi.advanceTimersByTime(1000);
    expect(secondsLeft(DEADLINE, serverNow(offset))).toBe(0);
  });

  it("ignores a device clock changed during the exam", () => {
    vi.setSystemTime(Date.parse(SERVER));
    const offset = clockOffset(SERVER);
    vi.advanceTimersByTime(60_000);
    vi.setSystemTime(Date.parse(SERVER) + 5 * HOUR);
    expect(secondsLeft(DEADLINE, serverNow(offset))).toBe(44 * 60);
  });

  it("sees a sleep that paused performance.now() and a changed clock, not normal ticks", () => {
    const before = clockDrift();
    vi.advanceTimersByTime(60_000);
    expect(clockJumped(before, clockDrift())).toBe(false);
    vi.setSystemTime(Date.now() + 20 * 60_000); // performance.now() stands still
    expect(clockJumped(before, clockDrift())).toBe(true);
    expect(clockJumped(0, -HOUR)).toBe(true);
  });

  it("the exam page never reads the device clock", () => {
    expect(readFileSync("src/components/learning/tests/exam-attempt.tsx", "utf8")).not.toMatch(/Date\.now\(|new Date\(\)/);
  });
});

describe("syncDue", () => {
  const due = { needed: true, running: false, finished: false, sinceSyncMs: Infinity };
  it("runs one sync at a time, at most one per RETRY_MS, none after the submit", () => {
    expect(syncDue(due)).toBe(true);
    expect(syncDue({ ...due, needed: false })).toBe(false);
    expect(syncDue({ ...due, running: true })).toBe(false);
    expect(syncDue({ ...due, finished: true })).toBe(false);
    expect(syncDue({ ...due, sinceSyncMs: RETRY_MS - 1 })).toBe(false);
    expect(60_000 / RETRY_MS).toBeLessThan(10); // POST /api/exam: 10 per minute
  });
});

describe("restoreStep", () => {
  const MIN = 60_000;
  const T = Date.parse(SERVER);
  const iso = (min: number) => new Date(T + min * MIN).toISOString();
  // Section 1 opened at 0; the page was last seen at minute 5; the exam ends at minute 45.
  const saved = { index: 1, startedAt: T, deadline: iso(45), seenAt: T + 5 * MIN };

  it("a plain reload keeps the section's start", () => {
    expect(restoreStep(saved, 3, { deadline: iso(45), unlocked_at: null }, T + 6 * MIN)).toEqual({ ...saved, seenAt: T + 6 * MIN });
  });

  it("a step of the old page (device time) keeps the section and restarts its time", () => {
    expect(restoreStep({ index: 2, startedAt: T - HOUR }, 3, { deadline: iso(45), unlocked_at: null }, T + 6 * MIN))
      .toEqual({ index: 2, startedAt: T + 6 * MIN, deadline: iso(45), seenAt: T + 6 * MIN });
  });

  it("gives the locked time back after the teacher's resume", () => {
    // Locked from 5 to 25: the deadline moved by 20 minutes, 5 minutes of the section are used.
    const step = restoreStep(saved, 3, { deadline: iso(65), unlocked_at: iso(25) }, T + 26 * MIN);
    expect(step).toEqual({ index: 1, startedAt: T + 20 * MIN, deadline: iso(65), seenAt: T + 26 * MIN });
    // The next reload does not shift again.
    expect(restoreStep(step, 3, { deadline: iso(65), unlocked_at: iso(25) }, T + 27 * MIN).startedAt).toBe(T + 20 * MIN);
  });

  it("also when the due date caps the new deadline, partly or fully", () => {
    for (const deadline of [iso(50), iso(45)]) {
      expect(restoreStep(saved, 3, { deadline, unlocked_at: iso(25) }, T + 26 * MIN).startedAt).toBe(T + 20 * MIN);
    }
  });

  it("follows the new deadline when an open page kept ticking through the lock", () => {
    const open = { ...saved, seenAt: T + 30 * MIN };
    expect(restoreStep(open, Infinity, { deadline: iso(65), unlocked_at: iso(25) }, T + 30 * MIN).startedAt).toBe(T + 20 * MIN);
  });

  it("starts from the first section without a usable step, and never in the future", () => {
    const session = { deadline: iso(45), unlocked_at: null };
    for (const raw of [null, "x", 3, {}, { ...saved, index: 3 }, { ...saved, index: -1 }, { ...saved, index: 0.5 }]) {
      expect(restoreStep(raw, 3, session, T)).toEqual({ index: 0, startedAt: T, deadline: iso(45), seenAt: T });
    }
    expect(restoreStep({ ...saved, startedAt: T + HOUR }, 3, session, T).startedAt).toBe(T);
  });
});

describe("autoAction", () => {
  const idle = { expired: false, sectionOver: false, last: false, pending: false, syncPending: false, sinceSubmitMs: Infinity };
  it("submits at the deadline and at the end of the last section, moves on after an earlier one", () => {
    expect(autoAction(idle)).toBeNull();
    expect(autoAction({ ...idle, expired: true })).toBe("submit");
    expect(autoAction({ ...idle, sectionOver: true, last: true })).toBe("submit");
    expect(autoAction({ ...idle, sectionOver: true })).toBe("advance");
  });
  it("waits while another action runs (useAction would drop the submit) and then submits", () => {
    expect(autoAction({ ...idle, expired: true, pending: true })).toBeNull();
    expect(autoAction({ ...idle, expired: true, pending: false })).toBe("submit");
  });
  it("retries a failed submit, but not in a tight loop", () => {
    expect(autoAction({ ...idle, expired: true, sinceSubmitMs: 1000 })).toBeNull();
    expect(autoAction({ ...idle, expired: true, sinceSubmitMs: RETRY_MS })).toBe("submit");
  });
  it("decides nothing before a pending sync, which may bring a later deadline", () => {
    expect(autoAction({ ...idle, expired: true, syncPending: true })).toBeNull();
    expect(autoAction({ ...idle, sectionOver: true, syncPending: true })).toBeNull();
  });
});
