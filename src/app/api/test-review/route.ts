import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireGroup, requireNoActiveTest, respond, session } from "@/lib/api";
import { explainMistakes, findMistakes, type Explained } from "@/lib/ai/mistake-review";
import { answerGate } from "@/lib/ai/tutor/answer-gate";
import { vi } from "@/lib/i18n/vi";
import { withLlm } from "@/lib/llm/resolve";
import { enforceRateLimit } from "@/lib/rate-limit";

// Up to four parallel SMART calls with one JSON retry each, cut at REVIEW_BUDGET_MS.
export const maxDuration = 60;
const REVIEW_BUDGET_MS = 50_000;

const input = z.object({ attempt_id: z.string().uuid() }).strict();

export type TestReview = {
  /** Every wrong question, also those past the explained maximum. */
  total_wrong: number;
  no_ai: boolean;
  /** Questions code could grade (essay and speaking are not). */
  total_graded: number;
  /** Longest run of right answers in test order; ungraded questions neither add to it nor break it. */
  best_streak: number;
  mistakes: ({ question_id: string; number: number; prompt: string; my_answer: string | null; question_type: string } & (Explained | { explanation: null }))[];
};

function bestStreak(rows: { is_correct: boolean | null }[]) {
  let best = 0;
  let run = 0;
  for (const { is_correct } of rows) {
    if (is_correct === null) continue;
    run = is_correct ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/**
 * M7-08: after a test is over, the student's wrong questions with an AI explanation and what to study next.
 * Grading stays in SQL: my_test_review opens only for the caller's graded attempt after the due date, without the key.
 */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const data = input.parse(await jsonBody(req));
    await requireNoActiveTest(ctx);
    enforceRateLimit(`test-review:${ctx.user.id}`, { limit: 5 });
    const deadlineAt = Date.now() + REVIEW_BUDGET_MS;
    const attempt = await ctx.db.from("test_attempts").select("tests(group_id)").eq("id", data.attempt_id).eq("student_id", ctx.user.id).maybeSingle();
    checkDb(attempt.error);
    if (!attempt.data?.tests) throw new HttpError(404, vi.api.notFound);
    const group = await requireGroup(ctx, attempt.data.tests.group_id);
    const review = await ctx.db.rpc("my_test_review", { p_attempt_id: data.attempt_id });
    if (review.error?.code === "42501") throw new HttpError(403, vi.tests.review.notYet, "REVIEW_NOT_OPEN");
    checkDb(review.error);

    const rows = review.data ?? [];
    const { mistakes, total } = await findMistakes(ctx, group.id, rows);
    const withSources = mistakes.filter((m) => m.chunks.length > 0);
    let noAi = false;
    // Nothing to ground an explanation on: no call, no use of the student's daily share.
    const explained = withSources.length === 0 ? new Map<number, Explained>() : await withLlm(group, ctx.user.id,
      (llm) => explainMistakes(ctx, { ...llm, deadlineAt }, group, withSources, (questionId) => answerGate(ctx.user.id, data.attempt_id, questionId)),
      () => { noAi = true; return new Map<number, Explained>(); });
    return {
      total_wrong: total,
      no_ai: noAi,
      total_graded: rows.filter((row) => row.is_correct !== null).length,
      best_streak: bestStreak(rows),
      mistakes: mistakes.map(({ number, row }) => ({
        question_id: row.question_id, number, prompt: row.prompt, my_answer: row.my_answer, question_type: row.question_type,
        ...(explained.get(number) ?? { explanation: null }),
      })),
    } satisfies TestReview;
  });
}
