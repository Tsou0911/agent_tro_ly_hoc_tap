import { z } from "zod";
import { checkDb, jsonBody, respond, session } from "@/lib/api";
import { CONSENT_KINDS, CONSENT_VERSION } from "@/lib/consent";
import { createAdminClient } from "@/lib/supabase/admin";

const input = z.object({ kind: z.enum(CONSENT_KINDS), granted: z.boolean() }).strict();

/** M8-01: records the student's answer (grant or withdraw) for the current consent text. Not exam-locked: it opens the exam. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const data = input.parse(await jsonBody(req));
    const saved = await ctx.db.rpc("record_consent", { p_kind: data.kind, p_granted: data.granted, p_version: CONSENT_VERSION });
    checkDb(saved.error);
    // Withdrawing the writing consent also deletes the style samples collected under it (M8-06).
    if (data.kind === "writing_baseline" && !data.granted) {
      const removed = await createAdminClient().from("writing_baselines").delete().eq("student_id", ctx.user.id);
      checkDb(removed.error);
    }
    return { kind: data.kind, granted: data.granted, version: CONSENT_VERSION };
  });
}
