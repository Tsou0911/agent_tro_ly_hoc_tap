import { z } from "zod";
import { checkDb, HttpError, jsonBody, respond, session } from "@/lib/api";
import { dbMessage } from "@/lib/i18n/db-errors";
import { vi } from "@/lib/i18n/vi";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireExamAccess } from "@/lib/exam/seb";

const play = z.object({ session_id: z.string().uuid(), section_id: z.string().uuid() }).strict();

/** Counts one listening play, then returns a 60-second signed URL. audio_path itself never reaches the client. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const { user } = ctx;
    const input = play.parse(await jsonBody(req));
    enforceRateLimit(`exam-audio:${user.id}`, { limit: 10 });
    await requireExamAccess(req, ctx, { sessionId: input.session_id });
    // SEC-01: service role for user.id, after the SEB and consent checks above.
    const admin = createAdminClient();
    const used = await admin.rpc("use_exam_audio_play", {
      p_session_id: input.session_id, p_section_id: input.section_id, p_student_id: user.id,
    });
    if (used.error?.code === "PT409") throw new HttpError(409, dbMessage(used.error.message), "NO_PLAYS_LEFT");
    checkDb(used.error);
    // use_exam_audio_play checked: own active session, before deadline, section of the session's test with audio.
    const section = await admin.from("test_sections").select("audio_path").eq("id", input.section_id).single();
    checkDb(section.error);
    const path = section.data?.audio_path;
    if (!path) throw new HttpError(404, vi.api.notFound);
    const signed = await admin.storage.from("exam-audio").createSignedUrl(path, 60);
    if (signed.error || !signed.data) throw new HttpError(502, vi.api.serviceUnavailable);
    return { url: signed.data.signedUrl, plays_used: used.data };
  });
}
