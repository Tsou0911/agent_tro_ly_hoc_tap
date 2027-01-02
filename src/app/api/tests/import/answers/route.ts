import { z } from "zod";
import { HttpError, jsonBody, requireGroup, respond, session } from "@/lib/api";
import { suggestAnswers } from "@/lib/ai/answer-suggest";
import { vi } from "@/lib/i18n/vi";
import { withLlm } from "@/lib/llm/resolve";
import { enforceRateLimit } from "@/lib/rate-limit";

// Up to three parallel SMART calls with one JSON retry each, cut at BUDGET_MS.
export const maxDuration = 60;
const BUDGET_MS = 50_000;

const input = z.object({
  group_id: z.string().uuid(),
  contexts: z.record(z.string().max(20), z.string().max(20_000)),
  questions: z.array(z.object({
    id: z.number().int().min(0).max(79),
    context: z.string().max(20),
    prompt: z.string().trim().min(1).max(2000),
    options: z.array(z.string().max(1000)).max(8),
    blanks: z.number().int().min(1).max(80),
  }).strict()).min(1).max(50),
}).strict();
const MAX_CHARS = 80_000;

/** M7-10: suggested answers for questions the key does not cover. The teacher asked for it; nothing is stored. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    enforceRateLimit(`test-import-ai:${ctx.user.id}`, { limit: 5 });
    const data = input.parse(await jsonBody(req));
    const group = await requireGroup(ctx, data.group_id);
    if (JSON.stringify(data).length > MAX_CHARS) throw new HttpError(413, vi.tests.import.aiTooLong);
    const deadlineAt = Date.now() + BUDGET_MS;
    return withLlm(group, null,
      async (llm) => ({ answers: await suggestAnswers({ ...llm, deadlineAt }, group.language, data.contexts, data.questions) }),
      () => { throw new HttpError(422, vi.tests.import.noAi, "NO_AI"); });
  });
}
