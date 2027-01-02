import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireGroup, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { draftTest, loadDraftSources, QUESTION_TYPES } from "@/lib/ai/test-draft";
import { withLlm } from "@/lib/llm/resolve";
import { enforceRateLimit } from "@/lib/rate-limit";

// LLM route: up to three parallel lanes of SMART calls (draftTest), cut at DRAFT_BUDGET_MS.
export const maxDuration = 60;
const DRAFT_BUDGET_MS = 50_000;
/** 20 questions take 16 calls when all goes well; one counted use of the shared AI must not become 48. */
const DRAFT_MAX_CALLS = 24;

const uuid = z.string().uuid();
const input = z.object({
  group_id: uuid,
  material_ids: z.array(uuid).min(1).max(20).optional(),
  topic: z.string().trim().min(2).max(200).optional(),
  count: z.number().int().min(1).max(20),
  /** What the teacher wants: kind of question, difficulty, content. */
  request: z.string().trim().max(500).default(""),
  types: z.array(z.enum(QUESTION_TYPES)).min(1).max(3).optional(),
}).strict().refine((d) => d.material_ids || d.topic, { path: ["topic"] });

/** Materials of the teacher's group, for the draft picker. */
export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const groupId = uuid.parse(new URL(req.url).searchParams.get("group_id"));
    await requireGroup(ctx, groupId);
    const result = await ctx.db.from("materials").select("id,title").eq("group_id", groupId).order("created_at", { ascending: false });
    checkDb(result.error);
    return { materials: result.data ?? [] };
  });
}

/** C-28: draft questions from course materials. Writes nothing: the builder form receives the draft. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    enforceRateLimit(`test-draft:${ctx.user.id}`, { limit: 5 });
    const data = input.parse(await jsonBody(req));
    const group = await requireGroup(ctx, data.group_id);
    const sources = await loadDraftSources(ctx, group.id, data.material_ids, data.topic);
    if (!sources.length) throw new HttpError(422, vi.tests.draft.noSource, "NO_SOURCE");
    const deadlineAt = Date.now() + DRAFT_BUDGET_MS;
    return withLlm(group, null,
      (llm) => draftTest({ ...llm, deadlineAt, budget: { maxCalls: DRAFT_MAX_CALLS, used: 0 } }, sources, { language: group.language, count: data.count, types: data.types ?? QUESTION_TYPES, topic: data.topic, propose: { request: data.request } }),
      () => { throw new HttpError(422, vi.tests.draft.noAi, "NO_AI"); });
  });
}
