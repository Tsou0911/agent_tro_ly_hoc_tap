import { z } from "zod";
import { checkDb, HttpError, jsonBody, respond, session } from "@/lib/api";
import { hasConsent } from "@/lib/consent";
import { examSections, type ExamQuestionView } from "@/lib/exam/answers";
import { requireSeb } from "@/lib/exam/seb";
import { vi } from "@/lib/i18n/vi";
import { enforceRateLimit } from "@/lib/rate-limit";

// Rule 12: exam routes never import the AI tutor. Submitting goes through PUT /api/tests (submit_test closes the session).
const uuid = z.string().uuid();
const start = z.object({ test_id: uuid }).strict();
const save = z.object({
  session_id: uuid,
  answers: z.record(uuid, z.string().max(10000)).refine((obj) => Object.keys(obj).length <= 80),
}).strict();

/** Starts or resumes the caller's exam: session, sections in order, seeded questions (no answer keys) and autosaved answers. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const { db, user } = ctx;
    const input = start.parse(await jsonBody(req));
    enforceRateLimit(`exam-start:${user.id}`, { limit: 10 });
    await requireSeb(req, ctx, { testId: input.test_id });
    // M8-01: proctored exams need the current telemetry consent (M8-04 also refuses to store events without it).
    const test = await db.from("tests").select("lockdown").eq("id", input.test_id).maybeSingle();
    checkDb(test.error);
    if (test.data && test.data.lockdown !== "off" && !(await hasConsent(db, user.id, "exam_telemetry"))) {
      throw new HttpError(403, vi.consent.required, "CONSENT_REQUIRED");
    }
    const started = await db.rpc("start_exam", { p_test_id: input.test_id, p_client_kind: "web" });
    checkDb(started.error);
    if (!started.data) throw new HttpError(404, vi.api.notFound);
    const exam = started.data;
    const [rows, plays] = await Promise.all([
      db.rpc("exam_questions", { p_session_id: exam.id }),
      db.from("exam_audio_plays").select("section_id,plays_used").eq("session_id", exam.id),
    ]);
    checkDb(rows.error);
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
      session: { id: exam.id, deadline: exam.deadline, last_seq: exam.last_seq },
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
    const { db, user } = ctx;
    const input = save.parse(await jsonBody(req));
    enforceRateLimit(`exam-save:${user.id}`, { limit: 60 });
    await requireSeb(req, ctx, { sessionId: input.session_id });
    const saved = await db.rpc("save_exam_answers", { p_session_id: input.session_id, p_answers: input.answers });
    checkDb(saved.error);
    return { saved_at: saved.data };
  });
}
