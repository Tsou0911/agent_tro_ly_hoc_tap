import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireNoActiveTest, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { createAdminClient } from "@/lib/supabase/admin";
import { gradeExerciseAttempt, type PrivateAnswerItem, type SubmittedAnswer } from "@/lib/exercise/grader";
import { submitExerciseAttemptSchema } from "@/lib/exercise/schemas";
import type { NormalizerProfile } from "@/lib/exercise/normalizer";
import { enforceRateLimit } from "@/lib/rate-limit";

const detailQuery = z.object({ attempt_id: z.string().uuid() }).strict();

/** Lists the student's self-learning attempts or returns one attempt's graded review snapshot. */
export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    await requireNoActiveTest(ctx);
    const searchParams = new URL(req.url).searchParams;
    const attemptId = searchParams.get("attempt_id");
    const mistakesOnly = searchParams.get("mistakes") === "1";

    if (mistakesOnly) {
      const language = searchParams.get("language");
      let query = ctx.db
        .from("exercise_responses")
        .select("id,attempt_id,question_id,submitted_answer,grade_status,score_ratio,graded_snapshot,created_at,questions!inner(id,exercise_set_id,knowledge_item_id,language,display_level,question_type,prompt_vi,prompt_target)")
        .eq("domain", "self_learning")
        .eq("student_id", ctx.user.id)
        .in("grade_status", ["incorrect", "partially_correct"])
        .eq("questions.domain", "self_learning")
        .eq("questions.status", "verified");
      if (language === "en-US" || language === "zh-CN") {
        query = query.eq("questions.language", language);
      }
      // shortcut: looks at the 400 newest wrong answers; de-duplicate in SQL if students repeat the same questions more than that.
      const respRes = await query.order("created_at", { ascending: false }).order("id").limit(400);
      checkDb(respRes.error);
      // The most recent mistake per question, at most 40 questions.
      const seen = new Set<string>();
      const rows = (respRes.data ?? []).filter((r) => !seen.has(r.question_id) && seen.add(r.question_id)).slice(0, 40);

      const setIds = [...new Set(rows.map((r) => r.questions.exercise_set_id))];
      const setRes = setIds.length > 0
        ? await ctx.db.from("exercise_sets").select("id,title_vi").in("id", setIds)
        : { data: [], error: null };
      checkDb(setRes.error);
      const setTitleById = new Map((setRes.data ?? []).map((s) => [s.id, s.title_vi]));

      return {
        mistakes: rows.map(({ questions: q, ...r }) => ({
          ...r,
          question: q,
          exercise_set_title: setTitleById.get(q.exercise_set_id) ?? "",
        })),
      };
    }

    if (attemptId) {
      const { attempt_id } = detailQuery.parse({ attempt_id: attemptId });
      const [attemptRes, responsesRes] = await Promise.all([
        ctx.db
          .from("exercise_attempts")
          .select("id,exercise_set_id,score,correct_count,total_count,started_at,submitted_at")
          .eq("id", attempt_id)
          .eq("domain", "self_learning")
          .eq("student_id", ctx.user.id)
          .maybeSingle(),
        ctx.db
          .from("exercise_responses")
          .select("id,question_id,question_version,submitted_answer,grade_status,score_ratio,graded_snapshot,created_at")
          .eq("attempt_id", attempt_id)
          .eq("domain", "self_learning")
          .eq("student_id", ctx.user.id)
          .order("created_at", { ascending: true }),
      ]);
      checkDb(attemptRes.error);
      checkDb(responsesRes.error);
      if (!attemptRes.data) throw new HttpError(404, vi.api.notFound);
      return { attempt: attemptRes.data, responses: responsesRes.data ?? [] };
    }

    const res = await ctx.db
      .from("exercise_attempts")
      .select("id,exercise_set_id,score,correct_count,total_count,started_at,submitted_at")
      .eq("domain", "self_learning")
      .eq("student_id", ctx.user.id)
      .order("submitted_at", { ascending: false })
      .limit(40);
    checkDb(res.error);
    return { attempts: res.data ?? [] };
  });
}

/**
 * Deterministic server-side grading for a Self-Learning exercise attempt (Rule 2, 3, 6, 12).
 * Reads private answers from learning_private.question_answers via service_role ONLY after auth + exam lock,
 * writes attempt + responses server-side, and returns static explanations & distractor notes post-submission.
 */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    await requireNoActiveTest(ctx);
    enforceRateLimit(`self-learn-attempt:${ctx.user.id}`, { limit: 10 });
    const input = submitExerciseAttemptSchema.parse(await jsonBody(req));

    const setRes = await ctx.db
      .from("exercise_sets")
      .select("id")
      .eq("id", input.exercise_set_id)
      .eq("domain", "self_learning")
      .eq("status", "verified")
      .maybeSingle();
    checkDb(setRes.error);
    if (!setRes.data) throw new HttpError(404, vi.api.notFound);

    // Only the questions of the drawn exam are graded; every id must be a different verified question of this set.
    const questionIds = [...new Set(input.responses.map((r) => r.question_id))];
    const qRes = await ctx.db
      .from("questions")
      .select("id,question_type,points,version")
      .eq("exercise_set_id", input.exercise_set_id)
      .eq("domain", "self_learning")
      .eq("status", "verified")
      .in("id", questionIds)
      .order("order_index", { ascending: true });
    checkDb(qRes.error);
    const questions = qRes.data ?? [];
    if (questionIds.length !== input.responses.length || questions.length !== questionIds.length) {
      throw new HttpError(400, vi.api.invalidData);
    }

    const admin = createAdminClient();
    const privateRes = await admin.rpc("get_question_answers", { p_question_ids: questionIds });
    checkDb(privateRes.error);

    const answersMap = new Map<string, PrivateAnswerItem>();
    for (const row of privateRes.data ?? []) {
      const notes = row.distractor_notes_vi && typeof row.distractor_notes_vi === "object" && !Array.isArray(row.distractor_notes_vi)
        ? (row.distractor_notes_vi as Record<string, string>)
        : {};
      answersMap.set(row.question_id, {
        question_id: row.question_id,
        accepted_answers: row.accepted_answers ?? [],
        normalizer_profile: row.normalizer_profile as NormalizerProfile,
        static_explanation_vi: row.static_explanation_vi ?? "",
        distractor_notes_vi: notes,
      });
    }

    const submittedMap = new Map<string, SubmittedAnswer>();
    for (const item of input.responses) {
      submittedMap.set(item.question_id, item.answer);
    }

    const graded = gradeExerciseAttempt(questions, answersMap, submittedMap);

    const saved = await admin.rpc("save_self_learn_attempt", {
      p_student_id: ctx.user.id,
      p_exercise_set_id: input.exercise_set_id,
      p_score: graded.score,
      p_correct_count: graded.correctCount,
      p_total_count: graded.totalCount,
      p_responses: graded.results.map((r) => ({
        question_id: r.question_id,
        question_version: r.question_version,
        submitted_answer: r.submitted_answer,
        grade_status: r.grade_status,
        score_ratio: r.score_ratio,
        graded_snapshot: {
          accepted_answers: r.accepted_answers,
          static_explanation_vi: r.static_explanation_vi,
          distractor_note_vi: r.distractor_note_vi,
        },
      })),
    });
    checkDb(saved.error);

    return {
      attempt_id: saved.data,
      score: graded.score,
      correct_count: graded.correctCount,
      total_count: graded.totalCount,
      results: graded.results,
    };
  });
}
