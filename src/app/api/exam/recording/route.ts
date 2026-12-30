import { z } from "zod";
import { checkDb, HttpError, respond, session, type Session } from "@/lib/api";
import { dbMessage } from "@/lib/i18n/db-errors";
import { vi } from "@/lib/i18n/vi";
import { sttModel, transcribe } from "@/lib/llm/client";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasConsent } from "@/lib/consent";
import { voiceEnabled } from "@/lib/speech/enabled";
import { requireExamAccess } from "@/lib/exam/seb";
import { speechFeatures, type SpeechFeatures } from "@/lib/integrity/speech";

export const runtime = "nodejs";
// Upload plus speech-to-text (up to 45 s) can outlast the default function limit.
export const maxDuration = 60;

// shortcut: 4 MiB keeps the body under Vercel's 4.5 MB request limit (the page stops at 2 min of 64 kbps audio, ~1 MiB);
// longer answers need a direct signed upload to Storage.
const MAX_RECORDING_BYTES = 4 * 1024 * 1024;
const EXT: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3" };
const fields = z.object({ session_id: z.string().uuid(), question_id: z.string().uuid() });
const e = vi.serverErrors.examRecording;

/**
 * M8-07: with voice_baseline consent, keeps the pace and pauses of this answer (never the audio) for READ_ALOUD.
 * Best effort: the answer is saved already, a missing sample only means less baseline data.
 */
async function keepSpeechSample(ctx: Session, admin: ReturnType<typeof createAdminClient>, ids: z.infer<typeof fields>, groupId: string, sample: SpeechFeatures | null) {
  try {
    if (!sample) {
      // Too short to measure: the sample of the recording this one replaced must not speak for it.
      await admin.from("voice_baselines").delete().eq("session_id", ids.session_id).eq("question_id", ids.question_id);
      return;
    }
    if (!(await hasConsent(ctx.db, ctx.user.id, "voice_baseline"))) return;
    // A new recording of the same question replaces its sample.
    await admin.from("voice_baselines").upsert({
      session_id: ids.session_id, question_id: ids.question_id, group_id: groupId, student_id: ctx.user.id, features: { ...sample },
    });
  } catch { /* See above. */ }
}

/**
 * A spoken exam answer: save_exam_recording checks the session and question, the server stores the recording
 * (re-recording replaces it), then its transcript becomes the draft answer. Rule 12: no AI tutor import here.
 */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const { user } = ctx;
    if (!voiceEnabled()) throw new HttpError(404, vi.api.notFound);
    if (Number(req.headers.get("content-length")) > MAX_RECORDING_BYTES + 64000) throw new HttpError(413, e.tooLarge);
    const form = await req.formData().catch(() => { throw new HttpError(400, vi.serverErrors.uploadBadForm); });
    const input = fields.parse({ session_id: form.get("session_id"), question_id: form.get("question_id") });
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new HttpError(400, e.noFile);
    const type = file.type.split(";")[0].trim().toLowerCase();
    const ext = EXT[type];
    if (!ext) throw new HttpError(415, e.type);
    if (file.size > MAX_RECORDING_BYTES) throw new HttpError(413, e.tooLarge);
    enforceRateLimit(`exam-recording:${user.id}`, { limit: 10 });
    await requireExamAccess(req, ctx, { sessionId: input.session_id });

    // Own active session before its deadline, a speaking question of its test; returns the object path.
    // SEC-01: service role for user.id, after the SEB and consent checks above.
    const admin = createAdminClient();
    const args = { p_session_id: input.session_id, p_question_id: input.question_id, p_ext: ext, p_student_id: user.id };
    const target = await admin.rpc("save_exam_recording", args);
    if (target.error?.code === "PT429") throw new HttpError(429, dbMessage(target.error.message), "RECORDING_LIMIT");
    checkDb(target.error);
    if (!target.data) throw new HttpError(404, vi.api.notFound);
    const stored = await admin.storage.from("exam-recordings")
      .upload(target.data, file, { contentType: type, upsert: true });
    if (stored.error) {
      await admin.rpc("refund_exam_recording", { p_session_id: input.session_id });
      throw new HttpError(502, e.storeFailed);
    }

    const groupId = target.data.split("/")[0];
    // Rule 9: without a transcript the recording stays for the teacher and the student types the answer.
    // The sample of the recording this one replaced goes with it.
    if (!sttModel()) { await keepSpeechSample(ctx, admin, input, groupId, null); throw new HttpError(422, e.sttOff, "STT_OFF"); }
    const result = await transcribe(file, `answer.${ext}`, { groupId }).catch(async (err) => { await keepSpeechSample(ctx, admin, input, groupId, null); throw err; });
    const transcript = result?.segments.map((s) => s.text).join(" ").trim().slice(0, 10000);
    if (!transcript) { await keepSpeechSample(ctx, admin, input, groupId, null); throw new HttpError(502, e.sttFailed, "STT_FAILED"); }
    const saved = await admin.rpc("save_exam_recording", { ...args, p_transcript: transcript });
    checkDb(saved.error);
    // The object path starts with the group id (save_exam_recording).
    await keepSpeechSample(ctx, admin, input, groupId, speechFeatures(result!.segments));
    return { transcript };
  });
}
