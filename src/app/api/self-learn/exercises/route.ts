import { z } from "zod";
import { checkDb, HttpError, readAll, requireNoActiveTest, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { drawExam, drawSize } from "@/lib/exercise/draw";
import { selfLearnLanguageSchema } from "@/lib/exercise/schemas";

const listQuerySchema = z.object({
  language: selfLearnLanguageSchema,
  level: z.string().trim().min(2).max(12).optional(),
  mode: z.enum(["practice", "mock_test"]).optional(),
}).strict();

const detailQuerySchema = z.object({
  set_id: z.string().uuid(),
  retry: z.string().uuid().optional(),
}).strict();

/**
 * Self-Learning Exercise Sets & Questions reader (0 LLM calls).
 * One set is a question pool: each open draws another exam from it, `retry` reshuffles the questions of an own attempt (S2-06).
 * Never queries learning_private.question_answers (Rule 3). Enforces exam lock (423).
 */
export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    await requireNoActiveTest(ctx);
    const raw = Object.fromEntries(new URL(req.url).searchParams);

    if (raw.set_id) {
      const { set_id, retry } = detailQuerySchema.parse(raw);
      const setRes = await ctx.db
        .from("exercise_sets")
        .select("id,slug,language,level_system,display_level,cefr_level,skill,mode,title_vi,description_vi,estimated_minutes,source_attribution")
        .eq("id", set_id)
        .eq("domain", "self_learning")
        .eq("status", "verified")
        .maybeSingle();
      checkDb(setRes.error);
      if (!setRes.data) throw new HttpError(404, vi.api.notFound);

      const qRes = await ctx.db
        .from("questions")
        .select("id,slug,exercise_set_id,knowledge_item_id,language,level_system,display_level,cefr_level,question_type,order_index,prompt_vi,prompt_target,passage,audio_url,options,points,version")
        .eq("exercise_set_id", set_id)
        .eq("domain", "self_learning")
        .eq("status", "verified")
        .order("order_index", { ascending: true });
      checkDb(qRes.error);
      const pool = (qRes.data ?? []).map((q) => ({ ...q, options: q.options as string[] })); // checked: jsonb array

      const seen = await readAll((from, to) =>
        ctx.db
          .from("exercise_responses")
          .select("attempt_id,question_id,created_at,exercise_attempts!inner(exercise_set_id)")
          .eq("exercise_attempts.exercise_set_id", set_id)
          .eq("domain", "self_learning")
          .eq("student_id", ctx.user.id)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      );
      const lastSeen = new Map(seen.map((r) => [r.question_id, r.created_at]));

      let questions;
      if (retry) {
        const asked = new Set(seen.filter((r) => r.attempt_id === retry).map((r) => r.question_id));
        const again = pool.filter((q) => asked.has(q.id));
        if (again.length === 0) throw new HttpError(404, vi.api.notFound);
        questions = drawExam(crypto.randomUUID(), again, new Map(), again.length);
      } else {
        questions = drawExam(crypto.randomUUID(), pool, lastSeen, drawSize(setRes.data.skill, pool));
      }
      const drawn = new Set(questions.map((q) => q.id));
      return {
        set: setRes.data,
        questions,
        pool_size: pool.length,
        unseen_left: pool.filter((q) => !lastSeen.has(q.id) && !drawn.has(q.id)).length,
      };
    }

    const params = listQuerySchema.parse(raw);
    let query = ctx.db
      .from("exercise_sets")
      .select("id,slug,language,level_system,display_level,cefr_level,skill,mode,title_vi,description_vi,estimated_minutes,source_attribution")
      .eq("domain", "self_learning")
      .eq("status", "verified")
      .eq("language", params.language);
    if (params.level) query = query.eq("display_level", params.level);
    if (params.mode) query = query.eq("mode", params.mode);

    const [setsRes, attemptsRes] = await Promise.all([
      query.order("display_level").order("title_vi").limit(60),
      ctx.db
        .from("exercise_attempts")
        .select("id,exercise_set_id,score,correct_count,total_count,submitted_at")
        .eq("domain", "self_learning")
        .eq("student_id", ctx.user.id)
        .order("submitted_at", { ascending: false })
        .limit(30),
    ]);
    checkDb(setsRes.error);
    checkDb(attemptsRes.error);

    return {
      sets: setsRes.data ?? [],
      recent_attempts: attemptsRes.data ?? [],
    };
  });
}
