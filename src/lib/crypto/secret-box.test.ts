import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { SecretBoxError, openSecret, sealSecret, secretLast4, teacherKeyContext, type SealedSecret } from "./secret-box";

const CONTEXT = teacherKeyContext("teacher-a");
const KEY = "sk-live-SECRET-abc";

const failureOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(SecretBoxError);
    return (error as SecretBoxError).failure;
  }
  throw new Error("expected SecretBoxError");
};

const flipFirstByte = (b64: string) => {
  const bytes = Buffer.from(b64, "base64");
  bytes[0] ^= 0xff;
  return bytes.toString("base64");
};

beforeEach(() => {
  vi.stubEnv("LLM_KEY_SECRET", randomBytes(32).toString("base64"));
  vi.stubEnv("LLM_KEY_VERSION", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("secret-box", () => {
  it("round-trips and uses a fresh IV each time (AC2)", () => {
    const a = sealSecret(` ${KEY} `, CONTEXT);
    const b = sealSecret(KEY, CONTEXT);
    expect(openSecret(a, CONTEXT)).toBe(KEY);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
    expect(a.version).toBe(1);
  });

  it("emits IV/tag sizes and base64 that pass the SQL CHECKs", () => {
    const sealed = sealSecret(KEY, CONTEXT);
    expect(Buffer.from(sealed.iv, "base64")).toHaveLength(12);
    expect(Buffer.from(sealed.tag, "base64")).toHaveLength(16);
    expect(sealed.iv).toMatch(/^[A-Za-z0-9+/]{16}$/);
    expect(sealed.tag).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(sealed.ciphertext).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
  });

  describe("decrypt_failed (AC7)", () => {
    let sealed: SealedSecret;
    beforeEach(() => {
      sealed = sealSecret(KEY, CONTEXT);
    });
    it("wrong LLM_KEY_SECRET", () => {
      vi.stubEnv("LLM_KEY_SECRET", randomBytes(32).toString("base64"));
      expect(failureOf(() => openSecret(sealed, CONTEXT))).toBe("decrypt_failed");
    });
    it("tampered ciphertext", () => {
      expect(failureOf(() => openSecret({ ...sealed, ciphertext: flipFirstByte(sealed.ciphertext) }, CONTEXT))).toBe("decrypt_failed");
    });
    it("tampered tag", () => {
      expect(failureOf(() => openSecret({ ...sealed, tag: flipFirstByte(sealed.tag) }, CONTEXT))).toBe("decrypt_failed");
    });
    it("tampered IV", () => {
      expect(failureOf(() => openSecret({ ...sealed, iv: flipFirstByte(sealed.iv) }, CONTEXT))).toBe("decrypt_failed");
    });
    it("IV or tag of the wrong length", () => {
      expect(failureOf(() => openSecret({ ...sealed, iv: "AAAA" }, CONTEXT))).toBe("decrypt_failed");
      expect(failureOf(() => openSecret({ ...sealed, tag: "AAAA" }, CONTEXT))).toBe("decrypt_failed");
    });
    it("another teacher's context", () => {
      expect(failureOf(() => openSecret(sealed, teacherKeyContext("teacher-b")))).toBe("decrypt_failed");
    });
  });

  it("reports version_mismatch after LLM_KEY_VERSION changes", () => {
    const sealed = sealSecret(KEY, CONTEXT);
    vi.stubEnv("LLM_KEY_VERSION", "2");
    expect(failureOf(() => openSecret(sealed, CONTEXT))).toBe("version_mismatch");
  });

  it("reports missing_secret and bad_secret", () => {
    vi.stubEnv("LLM_KEY_SECRET", "");
    expect(failureOf(() => sealSecret(KEY, CONTEXT))).toBe("missing_secret");
    vi.stubEnv("LLM_KEY_SECRET", randomBytes(16).toString("base64"));
    expect(failureOf(() => sealSecret(KEY, CONTEXT))).toBe("bad_secret");
  });

  it("rejects empty or oversized input", () => {
    expect(failureOf(() => sealSecret("   ", CONTEXT))).toBe("invalid_input");
    expect(failureOf(() => sealSecret("x".repeat(1025), CONTEXT))).toBe("invalid_input");
  });

  it("never leaks plaintext in message or stack (AC8)", () => {
    const sealed = sealSecret(KEY, CONTEXT);
    const errors: unknown[] = [];
    for (const fn of [
      () => openSecret({ ...sealed, tag: flipFirstByte(sealed.tag) }, CONTEXT),
      () => openSecret(sealed, "other"),
      () => sealSecret(KEY.repeat(100), CONTEXT),
    ]) {
      try {
        fn();
      } catch (error) {
        errors.push(error);
      }
    }
    expect(errors).toHaveLength(3);
    for (const error of errors) {
      expect(String((error as Error).message)).not.toContain("SECRET");
      expect(String((error as Error).stack)).not.toContain("sk-live");
    }
  });

  it("secretLast4 (AC9)", () => {
    expect(secretLast4(" sk-abcdef1234 ")).toBe("1234");
    expect(secretLast4("short")).toBe("");
  });

  it("imports without env (AC10)", async () => {
    vi.stubEnv("LLM_KEY_SECRET", "");
    vi.resetModules();
    await expect(import("./secret-box")).resolves.toBeDefined();
  });
});
