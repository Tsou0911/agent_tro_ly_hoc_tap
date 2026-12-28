import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { checkDb, HttpError, type Session } from "@/lib/api";
import { hasConsent } from "@/lib/consent";
import { vi } from "@/lib/i18n/vi";
import { createAdminClient } from "@/lib/supabase/admin";

/** SEB Config Key: 64 hex characters, copied by the teacher from the SEB configuration tool. */
export const SEB_KEY_RE = /^[0-9a-f]{64}$/;
const HEADER = "x-safeexambrowser-configkeyhash";

/** What SEB sends: SHA-256 hex of the absolute request URL (without fragment) followed by the Config Key. */
export function sebConfigKeyHash(url: string, configKey: string): string {
  return createHash("sha256").update(url.split("#")[0] + configKey).digest("hex");
}

export function isValidSebRequest(req: Request, configKey: string): boolean {
  const sent = Buffer.from((req.headers.get(HEADER) ?? "").toLowerCase());
  const expected = Buffer.from(sebConfigKeyHash(req.url, configKey));
  return sent.length === expected.length && timingSafeEqual(sent, expected);
}

/**
 * M8-08: a `lockdown='strict'` test answers only requests from Safe Exam Browser with this test's Config Key.
 * The key sits in test_seb_keys, which only service_role reads. It is computed from the .seb file students receive, so a
 * student who opens that file can still forge the header: this deters, it does not prove SEB is running.
 * Returns the test's lockdown, or null when the student cannot see the test or session (the RPC that follows refuses it).
 */
export async function requireSeb(req: Request, ctx: Session, ref: { testId: string } | { sessionId: string }) {
  let testId = "testId" in ref ? ref.testId : null;
  if (!testId) {
    const own = await ctx.db.from("exam_sessions").select("test_id").eq("id", (ref as { sessionId: string }).sessionId).maybeSingle();
    checkDb(own.error);
    if (!own.data) return null;
    testId = own.data.test_id;
  }
  const test = await ctx.db.from("tests").select("lockdown").eq("id", testId).maybeSingle();
  checkDb(test.error);
  const lockdown = test.data?.lockdown ?? null;
  if (lockdown !== "strict") return lockdown;
  const key = await createAdminClient().from("test_seb_keys").select("config_key").eq("test_id", testId).maybeSingle();
  checkDb(key.error);
  if (!key.data || !isValidSebRequest(req, key.data.config_key)) throw new HttpError(403, vi.api.sebRequired, "SEB_REQUIRED");
  return lockdown;
}

/**
 * SEC-01 (audit HIGH-1): the exam RPCs trust the server for these checks on a proctored test, so every exam route runs
 * this before its service-role RPC: SEB for 'strict', the current telemetry consent for 'web' and 'strict' (M8-01).
 */
export async function requireExamAccess(req: Request, ctx: Session, ref: { testId: string } | { sessionId: string }) {
  const lockdown = await requireSeb(req, ctx, ref);
  if (lockdown && lockdown !== "off" && !(await hasConsent(ctx.db, ctx.user.id, "exam_telemetry"))) {
    throw new HttpError(403, vi.consent.required, "CONSENT_REQUIRED");
  }
}
