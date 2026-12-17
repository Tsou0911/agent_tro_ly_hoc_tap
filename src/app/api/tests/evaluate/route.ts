import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireGroup, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { evaluateAnswer, SUBJECTIVE_TYPES, type SubjectiveType } from "@/lib/ai/evaluator";
import { withLlm } from "@/lib/llm/resolve";
import { enforceRateLimit } from "@/lib/rate-limit";

// LLM route: one SMART call plus one JSON retry, each up to 30 s, cut at EVALUATE_BUDGET_MS.
export const maxDuration = 60;
const EVALUATE_BUDGET_MS = 50_000;

const input = z.object({ attempt_id: z.string().uuid(), question_id: z.string().uuid() }).strict();
const subjective = (type: string): type is SubjectiveType => (SUBJECTIVE_TYPES as readonly string[]).includes(type);

/** M7-06: AI score suggestion for one essay/speaking answer. Writes nothing: the teacher grades with PATCH /api/tests. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const data = input.parse(await jsonBody(req));
    // Teacher's own client: RLS plus requireGroup keep rubrics and answers inside the teacher's groups.
    const attempt = await ctx.db.from("test_attempts").select("id,test_id,answers").eq("id", data.attempt_id).maybeSingle();
    checkDb(attempt.error);
    if (!attempt.data) throw new HttpError(404, vi.api.notFound);
    const test = await ctx.db.from("tests").select("id,group_id").eq("id", attempt.data.test_id).maybeSingle();
    checkDb(test.error);
    if (!test.data) throw new HttpError(404, vi.api.notFound);
    const group = await requireGroup(ctx, test.data.group_id);
    const question = await ctx.db.from("test_questions").select("id,question_type,prompt,rubric,points")
      .eq("id", data.question_id).eq("test_id", attempt.data.test_id).maybeSingle();
    checkDb(question.error);
    if (!question.data) throw new HttpError(404, vi.api.notFound);
    const q = question.data;
    const type = q.question_type;
    if (!subjective(type)) throw new HttpError(422, vi.tests.evaluate.notSubjective, "NOT_SUBJECTIVE");
    const answer = String((attempt.data.answers as Record<string, unknown> | null)?.[q.id] ?? "").trim();
    if (!answer) throw new HttpError(422, vi.tests.evaluate.noAnswer, "NO_ANSWER");
    enforceRateLimit(`test-evaluate:${ctx.user.id}`, { limit: 10 });
    const deadlineAt = Date.now() + EVALUATE_BUDGET_MS;
    return withLlm(group, null,
      (llm) => evaluateAnswer({ ...llm, deadlineAt }, {
        language: group.language, question_type: type, question: q.prompt,
        rubric: q.rubric ?? "", points: Number(q.points), answer,
      }),
      () => { throw new HttpError(422, vi.tests.evaluate.noAi, "NO_AI"); });
  });
}
