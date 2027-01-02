import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearStrikes, DUPLICATE_MS, guardMessage, MIN_GAP_MS, PAUSE_MS, resetMessageGuard, strike, STRIKE_WINDOW_MS } from "./message-guard";

vi.mock("server-only", () => ({}));

const T0 = 1_800_000_000_000;
const send = (text: string, now: number, key = "chat:u1", scope?: string) => guardMessage(key, text, { scope, now });
const code = (action: () => unknown) => {
  try {
    action();
  } catch (error) {
    const { status, code: name } = error as { status: number; code: string };
    return `${status} ${name}`;
  }
  return "ok";
};

beforeEach(resetMessageGuard);

describe("guardMessage", () => {
  it("rejects a second message within 2 seconds without a strike", () => {
    expect(code(() => send("Câu một là gì?", T0))).toBe("ok");
    for (let i = 1; i <= 5; i++) expect(code(() => send("Câu hai là gì?", T0 + i))).toBe("429 MESSAGE_COOLDOWN");
    expect(code(() => send("Câu hai là gì?", T0 + MIN_GAP_MS))).toBe("ok");
  });

  it("rejects the same text in the same scope for 45 seconds, whatever the spacing", () => {
    send("Thì  hiện tại?", T0, "k", "a");
    expect(code(() => send("Thì hiện tại? ", T0 + 5_000, "k", "a"))).toBe("409 MESSAGE_DUPLICATE");
    expect(code(() => send("Thì hiện tại?", T0 + 10_000, "k", "b"))).toBe("ok");
    expect(code(() => send("Thì hiện tại?", T0 + DUPLICATE_MS, "k", "a"))).toBe("ok");
  });

  it("treats a corrected capital or comma as a new message", () => {
    send("ich mag das buch", T0);
    expect(code(() => send("Ich mag das Buch", T0 + 3_000))).toBe("ok");
    expect(code(() => send("Ich mag das Buch.", T0 + 6_000))).toBe("ok");
  });

  it("pauses after the third violation, names the minutes left, then opens again", () => {
    for (let i = 0; i < 3; i++) expect(code(() => send("???", T0 + i * 3_000))).toBe("400 MESSAGE_JUNK");
    const paused = T0 + 6_000;
    expect(code(() => send("Thì hiện tại là gì?", paused + 3_000))).toBe("429 CHAT_PAUSED");
    expect(() => send("Thì hiện tại là gì?", paused + PAUSE_MS - 90_000)).toThrow("2 phút");
    expect(code(() => send("Thì hiện tại là gì?", paused + PAUSE_MS))).toBe("ok");
  });

  it("counts violations inside 10 minutes only, and restarts after clearStrikes", () => {
    strike("k", T0);
    strike("k", T0 + 1);
    strike("k", T0 + STRIKE_WINDOW_MS + 1);
    expect(code(() => send("Chào bạn", T0 + STRIKE_WINDOW_MS + 2, "k"))).toBe("ok");
    strike("k", T0 + STRIKE_WINDOW_MS + 3);
    clearStrikes("k");
    strike("k", T0 + STRIKE_WINDOW_MS + 4);
    strike("k", T0 + STRIKE_WINDOW_MS + 5);
    expect(code(() => send("Chào bạn nhé", T0 + STRIKE_WINDOW_MS + 5_000, "k"))).toBe("ok");
  });

  it("release() lets the same message through at once", () => {
    const guard = send("Câu trong ảnh nghĩa là gì?", T0);
    guard.release();
    expect(code(() => send("Câu trong ảnh nghĩa là gì?", T0 + 1))).toBe("ok");
  });

  it("release() of an older message leaves the newer one guarded", () => {
    const older = send("Câu một là gì?", T0);
    send("Câu hai là gì?", T0 + 3_000);
    older.release();
    expect(code(() => send("Câu ba là gì?", T0 + 3_500))).toBe("429 MESSAGE_COOLDOWN");
    expect(code(() => send("Câu hai là gì?", T0 + 6_000))).toBe("409 MESSAGE_DUPLICATE");
  });

  it("keeps keys apart: a pause in the tutor does not touch practice", () => {
    for (let i = 0; i < 3; i++) strike("chat:u1", T0);
    expect(code(() => send("Xin chào", T0 + 1, "chat:u1"))).toBe("429 CHAT_PAUSED");
    expect(code(() => send("Xin chào", T0 + 1, "practice:u1"))).toBe("ok");
  });

  it("forgets the least recently used key past 10,000", () => {
    for (let i = 0; i < 3; i++) strike("old", T0);
    for (let i = 0; i < 3; i++) strike("recent", T0);
    for (let i = 0; i < 9_998; i++) strike(`k${i}`, T0);
    expect(code(() => send("Xin chào", T0 + 1, "recent"))).toBe("429 CHAT_PAUSED");
    strike("one-more", T0);
    expect(code(() => send("Xin chào", T0 + 1, "recent"))).toBe("429 CHAT_PAUSED");
    expect(code(() => send("Xin chào", T0 + 1, "old"))).toBe("ok");
  });
});
