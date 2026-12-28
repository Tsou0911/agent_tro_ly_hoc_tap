import { isIP } from "node:net";
import { z } from "zod";
import { checkDb, HttpError, jsonBody, respond, session } from "@/lib/api";
import { hasConsent } from "@/lib/consent";
import { CLIENT_EVENT_TYPES, MAX_BATCH } from "@/lib/exam/lockdown";
import { requireSeb } from "@/lib/exam/seb";
import { vi } from "@/lib/i18n/vi";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

// Rule 12: exam routes never import the AI tutor. Rule 13: nothing is stored without the current telemetry consent.
const batch = z.object({
  session_id: z.string().uuid(),
  events: z.array(z.object({
    seq: z.number().int().min(1).max(2_000_000_000),
    type: z.enum(CLIENT_EVENT_TYPES),
    client_at: z.string().datetime({ offset: true }),
    meta: z.record(z.string().max(40), z.string().max(40)).refine((m) => Object.keys(m).length <= 1).optional(), // the page sends one short value
  }).strict()).min(1).max(MAX_BATCH),
}).strict();

/** The proxy's view of the client (first x-forwarded-for hop, else x-real-ip); null when absent or not an IP address. */
function clientIp(headers: Headers) {
  const ip = (headers.get("x-forwarded-for")?.split(",")[0] ?? headers.get("x-real-ip") ?? "").trim();
  return isIP(ip) ? ip : null;
}

/**
 * M8-04 + M8-02: stores a batch of the student's exam events and answers what the violation policy decided:
 * { violations, max, action: "none" | "warn" | "locked" | "submitted" }.
 */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const { db, user } = ctx;
    const input = batch.parse(await jsonBody(req));
    enforceRateLimit(`exam-telemetry:${user.id}`, { limit: 30 });
    await requireSeb(req, ctx, { sessionId: input.session_id });
    if (!(await hasConsent(db, user.id, "exam_telemetry"))) {
      throw new HttpError(403, vi.consent.required, "CONSENT_REQUIRED");
    }
    // Service role: only this route may write telemetry, with IP and user agent the client cannot choose.
    const result = await createAdminClient().rpc("record_exam_events", {
      p_student_id: user.id,
      p_session_id: input.session_id,
      p_events: input.events,
      p_ip: clientIp(req.headers),
      p_user_agent: req.headers.get("user-agent")?.slice(0, 1000) || null,
    });
    checkDb(result.error);
    if (!result.data) throw new HttpError(500, vi.api.queryFailed);
    const { violations, max, action } = result.data;
    return { violations, max, action };
  });
}
