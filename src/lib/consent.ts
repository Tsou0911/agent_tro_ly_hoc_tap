import { dbFailure, type Session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import type { ConsentKind } from "@/types/database";

/** M8-01: bump when the consent text in vi.consent changes; older answers then no longer count. */
export const CONSENT_VERSION = "2026-12-17";
export const CONSENT_KINDS = ["exam_telemetry", "voice_baseline", "writing_baseline"] as const satisfies readonly ConsentKind[];

/** The student's latest answer for this kind, read through RLS; only a grant of the current text counts. */
export async function hasConsent(db: Session["db"], studentId: string, kind: ConsentKind): Promise<boolean> {
  const latest = await db.from("consents").select("granted,policy_version").eq("student_id", studentId).eq("kind", kind)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (latest.error) throw dbFailure(latest.error, vi.api.serviceUnavailable);
  return latest.data?.granted === true && latest.data.policy_version === CONSENT_VERSION;
}
