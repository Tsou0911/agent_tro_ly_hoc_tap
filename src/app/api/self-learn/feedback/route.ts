import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireNoActiveTest, respond, session } from "@/lib/api";
import { isInjection } from "@/lib/ai/guardrails";
import { practiceFeedback, practicePrompt } from "@/lib/ai/prompts";
import { getActiveLocale } from "@/lib/i18n";
import { vi } from "@/lib/i18n/vi";
import { languageName } from "@/lib/languages";
import { completeJson } from "@/lib/llm/client";
import { withLlm } from "@/lib/llm/resolve";
import { enforceRateLimit } from "@/lib/rate-limit";

export const maxDuration = 60;
const TURN_BUDGET_MS = 25_000;

const feedbackSchema = z.object({ attempt_id: z.string().uuid(), question_id: z.string().uuid() }).strict();
/** The levels practicePrompt knows, by CEFR level. */
const LEVEL_HINT: Record<string, string> = { A1: "starting", A2: "progressing", B1: "solid" };

type FeedbackResult = { feedback: string; feedback_vi: string | null; no_ai: boolean };

/**
 * S2-13: AI comments on the student's own submitted writing or spoken answer, on request only (self-learning caps).
 * The text is read from the saved attempt, never from the request. No score and no rewriting (practicePrompt).
 */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    await requireNoActiveTest(ctx);
    enforceRateLimit(`self-learn-feedback:${ctx.user.id}`, { limit: 6, windowMs: 60_000 });
    const input = feedbackSchema.parse(await jsonBody(req));

    const saved = await ctx.db
      .from("exercise_responses")
      .select("submitted_answer,questions!inner(question_type,prompt_vi,prompt_target,language,display_level,audio_url)")
      .eq("attempt_id", input.attempt_id)
      .eq("question_id", input.question_id)
      .eq("student_id", ctx.user.id)
      .eq("domain", "self_learning")
      .maybeSingle();
    checkDb(saved.error);
    if (!saved.data || saved.data.questions.question_type !== "open_response") throw new HttpError(404, vi.api.notFound);
    const q = saved.data.questions;
    const work = typeof saved.data.submitted_answer === "string" ? saved.data.submitted_answer.trim() : "";
    if (!work) throw new HttpError(400, vi.api.invalidData);
    if (isInjection(work)) return { feedback: vi.guard.injection, feedback_vi: null, no_ai: false } satisfies FeedbackResult;

    const locale = getActiveLocale();
    return withLlm<FeedbackResult>(
      { kind: "self_learning", studentId: ctx.user.id },
      async (llm) => ({
        ...(await completeJson({ ...llm, deadlineAt: Date.now() + TURN_BUDGET_MS }, "FAST", [
          { role: "system", content: practicePrompt(languageName(q.language), locale) },
          { role: "user", content: JSON.stringify({ language: q.language, mode: q.audio_url ? "speaking" : "writing", level: LEVEL_HINT[q.display_level], topic: `${q.prompt_vi} ${q.prompt_target}`.trim(), work }) },
        ], practiceFeedback(locale))),
        no_ai: false,
      }),
      () => ({ feedback: vi.selfLearn.open.noAi, feedback_vi: null, no_ai: true }),
    );
  });
}
