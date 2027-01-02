import { z } from "zod";
import { checkDb, HttpError, jsonBody, respond, session } from "@/lib/api";
import { examSections, type ExamQuestionView } from "@/lib/exam/answers";
import { requireExamAccess } from "@/lib/exam/seb";
import { dbMessage } from "@/lib/i18n/db-errors";
import { vi } from "@/lib/i18n/vi";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

// Rule 12: exam routes never import the AI tutor. Submitting goes through PUT /api/tests (submit_test closes the session).
// SEC-01: the exam RPCs run with the service role for user.id, only after requireExamAccess (SEB + consent).
const uuid = z.string().uuid();
const start = z.object({ test_id: uuid }).strict();
const save = z.object({
  session_id: uuid,
  answers: z.record(uuid, z.string().max(10000)).refine((obj) => Object.keys(obj).length <= 80),
  // Which page load sent this and its number there: a save that arrives late must not overwrite a newer one.
  page: uuid.optional(),
  seq: z.number().int().min(1).max(2_147_483_647).optional(),
}).strict();

/** checkDb plus a stable code for the page: EXAM_EXPIRED (time is up, a submit is still accepted) or EXAM_CLOSED (submitted, locked, expired). */
async function checkExam(error: Parameters<typeof checkDb>[0], admin: ReturnType<typeof createAdminClient>, testId: string, studentId: string) {
  if (error?.code === "23505") throw new HttpError(409, vi.tests.taking.alreadySubmitted, "EXAM_CLOSED");
  if (error?.code === "P0001") {
    const found = await admin.from("exam_sessions").select("status,deadline").eq("test_id", testId).eq("student_id", studentId).maybeSingle();
    const now = found.data;
    if (now && now.status !== "active") throw new HttpError(400, dbMessage(error.message), "EXAM_CLOSED");
    // Active with time left: the teacher resumed it after the refusal. No code, so the page asks again instead of submitting.
    if (now?.deadline && Date.parse(now.deadline) <= Date.now()) throw new HttpError(400, dbMessage(error.message), "EXAM_EXPIRED");
  }
  checkDb(error);
}

/** Starts or resumes the caller's exam: session, sections in order, seeded questions (no answer keys) and autosaved answers. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const { db, user } = ctx;
    const input = start.parse(await jsonBody(req));
    enforceRateLimit(`exam-start:${user.id}`, { limit: 10 });
    await requireExamAccess(req, ctx, { testId: input.test_id });
    const admin = createAdminClient();
    const started = await admin.rpc("start_exam", { p_test_id: input.test_id, p_client_kind: "web", p_student_id: user.id });
    await checkExam(started.error, admin, input.test_id, user.id);
    if (!started.data) throw new HttpError(404, vi.api.notFound);
    const exam = started.data;
    const [rows, plays] = await Promise.all([
      admin.rpc("exam_questions", { p_session_id: exam.id, p_student_id: user.id }),
      db.from("exam_audio_plays").select("section_id,plays_used").eq("session_id", exam.id),
    ]);
    await checkExam(rows.error, admin, input.test_id, user.id);
    checkDb(plays.error);
    const questions: ExamQuestionView[] = (rows.data ?? []).map((q) => ({
      id: q.id,
      section_id: q.section_id,
      question_type: q.question_type,
      prompt: q.prompt,
      options: Array.isArray(q.options) ? q.options.filter((o): o is string => typeof o === "string") : [],
      points: q.points,
    }));
    return {
      // last_seq: M8-04 telemetry continues its seq numbers after a reload.
      // server_now: the page counts down in server time; unlocked_at: it gives a section the locked time back (AUD-01).
      session: {
        id: exam.id, deadline: exam.deadline, last_seq: exam.last_seq, unlocked_at: exam.unlocked_at, server_now: new Date().toISOString(),
      },
      sections: examSections(rows.data ?? [], plays.data ?? []),
      questions,
      answers: exam.draft_answers ?? {},
    };
  });
}

/** Autosave: replaces the session's draft answers (save_exam_answers refuses other students, closed sessions, late saves). */
export function PUT(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const { user } = ctx;
    const input = save.parse(await jsonBody(req));
    enforceRateLimit(`exam-save:${user.id}`, { limit: 60 });
    await requireExamAccess(req, ctx, { sessionId: input.session_id });
    const saved = await createAdminClient().rpc("save_exam_answers", {
      p_session_id: input.session_id, p_answers: input.answers, p_student_id: user.id, p_page: input.page, p_seq: input.seq,
    });
    checkDb(saved.error);
    return { saved_at: saved.data };
  });
}
