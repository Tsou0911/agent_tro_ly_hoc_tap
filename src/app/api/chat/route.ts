import { z } from "zod";
import { checkDb, jsonBody, requireGroup, requireNoActiveTest, respond, session, type Session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { createAdminClient } from "@/lib/supabase/admin";
import { isGreeting, screenQuestion } from "@/lib/ai/guardrails";
import { clearStrikes, guardMessage, strike } from "@/lib/ai/message-guard";
import { tutor, type TutorResponse } from "@/lib/ai/tutor/orchestrator";
import { withLlm } from "@/lib/llm/resolve";
import { noAiTutor } from "@/lib/ai/tutor/no-ai";
import { trimHistory } from "@/lib/ai/tutor/history";
import { enforceRateLimit } from "@/lib/rate-limit";

// LLM routes: a tutor turn makes <= 2 provider calls per tier (teacher key, then trial), cut at TURN_BUDGET_MS from request start.
export const maxDuration = 60;
const TURN_BUDGET_MS = 25_000;

const input = z.object({
  group_id: z.string().uuid(), question: z.string().trim().min(1).max(3000),
  image: z.string().max(4_000_000).regex(/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/u).optional(),
  ocr_text: z.string().trim().max(5000).optional(),
}).strict();

const MESSAGE_COLUMNS = "id,role,content,response_type,citations,created_at";

/** The student's own last 30 tutor messages in this group, oldest first. */
export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const groupId = z.string().uuid().parse(new URL(req.url).searchParams.get("group_id"));
    await requireGroup(ctx, groupId);
    await requireNoActiveTest(ctx);
    const result = await ctx.db.from("tutor_messages").select(MESSAGE_COLUMNS)
      .eq("group_id", groupId).eq("student_id", ctx.user.id)
      .order("created_at", { ascending: false }).limit(30);
    checkDb(result.error);
    return { messages: (result.data ?? []).reverse() };
  });
}

type Input = z.infer<typeof input>;
type Group = Awaited<ReturnType<typeof requireGroup>>;

/** One tutor turn. A question code can settle never reaches withLlm, so it costs no tokens and no daily share. */
async function answer(ctx: Session, group: Group, data: Input, deadlineAt: number): Promise<TutorResponse> {
  const screened = screenQuestion(data.question);
  if (screened) return { ...screened, citations: [] };
  if (isGreeting(data.question) && !data.image && !data.ocr_text) return { type: "offtopic", answer: vi.ai.greeting, citations: [] };
  // History is read through RLS from rows only the server writes, so the client cannot invent tutor turns.
  const recent = await ctx.db.from("tutor_messages").select("role,content,response_type,citations")
    .eq("group_id", data.group_id).eq("student_id", ctx.user.id)
    .order("created_at", { ascending: false }).limit(12);
  checkDb(recent.error);
  const history = trimHistory((recent.data ?? []).reverse());
  return withLlm(group, ctx.user.id, (llm) => tutor(ctx, { ...data, language: group.language }, { ...llm, deadlineAt }, history), () => noAiTutor(ctx, data));
}

async function turn(ctx: Session, group: Group, data: Input, guardKey: string, deadlineAt: number) {
  const askedAt = new Date().toISOString();
  const result = await answer(ctx, group, data, deadlineAt);
  const admin = createAdminClient();
  const saved = await admin.from("tutor_messages").insert([
    { group_id: data.group_id, student_id: ctx.user.id, role: "user", content: data.image ? `${data.question} [ảnh]` : data.question, created_at: askedAt },
    { group_id: data.group_id, student_id: ctx.user.id, role: "assistant", content: result.answer.slice(0, 6000),
      response_type: result.type, citations: result.citations, created_at: new Date(Math.max(Date.now(), Date.parse(askedAt) + 1)).toISOString() }, // same clock as the question, always after it
  ], { defaultToNull: false }); // a bulk insert would otherwise send NULL for keys one row omits (citations)
  // P0001: the daily cap on stored messages. The answer has been paid for, so the student still gets it.
  const full = saved.error?.code === "P0001";
  if (!full) checkDb(saved.error);
  // doc_question ticks off "Đọc" in the weekly plan, so an off-topic question or a greeting must not log one.
  const log = full || result.type === "offtopic" ? { error: null } : await admin.from("activity_events").insert({
    group_id: data.group_id,
    student_id: ctx.user.id,
    event_type: "doc_question",
    numeric_value: 1,
    metadata: {
      response_type: result.type,
      citation_count: result.citations.length,
      ...(result.escalation_id ? { escalation_id: result.escalation_id } : {}),
    },
  });
  checkDb(log.error);
  // Last, so a failed save that the student sends again counts once.
  if (result.off_topic) strike(guardKey);
  else if (result.type !== "refused") clearStrikes(guardKey);
  return {
    type: result.type,
    answer: result.answer,
    citations: result.citations,
    escalation_id: result.escalation_id,
    // Only search steps reach the client: escalation reasons and tool details stay server-side.
    trace: result.trace?.filter((step) => step.action === "search"),
    cards: result.cards,
  };
}

export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const guardKey = `chat:${ctx.user.id}`;
    enforceRateLimit(guardKey, { limit: 6, windowMs: 60_000 });
    const data = input.parse(await jsonBody(req));
    const group = await requireGroup(ctx, data.group_id);
    await requireNoActiveTest(ctx);
    const deadlineAt = Date.now() + TURN_BUDGET_MS;
    const guard = guardMessage(guardKey, data.question, { scope: `${data.group_id}:${data.ocr_text?.length ?? 0}:${data.image?.length ?? 0}` });
    try {
      const result = await turn(ctx, group, data, guardKey, deadlineAt);
      // No AI this time (used up or down): asking again later is not spam. Strikes and the rate limit stay.
      if (result.type === "no_ai") guard.release();
      return result;
    } catch (error) {
      guard.release(); // e.g. 422 OCR_REQUIRED: the browser sends the same question again with ocr_text
      throw error;
    }
  });
}
