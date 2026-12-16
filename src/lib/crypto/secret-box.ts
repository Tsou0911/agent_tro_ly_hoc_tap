import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** Base64 fields that match the key_* columns of teacher_llm_settings. */
export type SealedSecret = { ciphertext: string; iv: string; tag: string; version: number };
export type SecretBoxFailure = "missing_secret" | "bad_secret" | "version_mismatch" | "decrypt_failed" | "invalid_input";

/** The message is only the failure code, never key material. */
export class SecretBoxError extends Error {
  constructor(readonly failure: SecretBoxFailure) {
    super(failure);
    this.name = "SecretBoxError";
  }
}

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MAX_PLAIN = 1024;

// Env is read on every call so `next build` works without it.
function secretKey(): Buffer {
  const raw = process.env.LLM_KEY_SECRET?.trim();
  if (!raw) throw new SecretBoxError("missing_secret");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new SecretBoxError("bad_secret");
  return key;
}

function keyVersion(): number {
  const raw = process.env.LLM_KEY_VERSION?.trim();
  if (!raw) return 1;
  const version = Number(raw);
  if (!Number.isInteger(version) || version < 1) throw new SecretBoxError("bad_secret");
  return version;
}

export function sealSecret(plain: string, context: string): SealedSecret {
  const value = typeof plain === "string" ? plain.trim() : "";
  if (!value || value.length > MAX_PLAIN) throw new SecretBoxError("invalid_input");
  const key = secretKey();
  const version = keyVersion();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    version,
  };
}

export function openSecret(sealed: SealedSecret, context: string): string {
  const key = secretKey();
  if (sealed.version !== keyVersion()) throw new SecretBoxError("version_mismatch");
  const iv = Buffer.from(sealed.iv ?? "", "base64");
  const tag = Buffer.from(sealed.tag ?? "", "base64");
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new SecretBoxError("decrypt_failed");
  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(Buffer.from(context, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(Buffer.from(sealed.ciphertext ?? "", "base64")), decipher.final()]).toString("utf8");
  } catch {
    // Node's error is dropped on purpose: only the failure code leaves this module.
    throw new SecretBoxError("decrypt_failed");
  }
}

/** Last 4 characters for display; keys under 8 characters show nothing so most of the key stays hidden. */
export function secretLast4(plain: string): string {
  const value = plain.trim();
  return value.length < 8 ? "" : value.slice(-4);
}

export const teacherKeyContext = (teacherId: string) => `teacher_llm_settings:${teacherId}`;
