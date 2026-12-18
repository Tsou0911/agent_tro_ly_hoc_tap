import { z } from "zod";
import { checkDb, jsonBody, requireGroup, requireNoActiveTest, respond, session } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { tutor } from "@/lib/ai/tutor/orchestrator";
import { withLlm } from "@/lib/llm/resolve";
import { noAiTutor } from "@/lib/ai/tutor/no-ai";
import { trimHistory } from "@/lib/ai/tutor/history";
import { enforceRateLimit } from "@/lib/rate-limit";

// LLM routes: a tutor turn makes up to ~9 provider calls (classifier, planner steps, JSON retries), each with a
// 30 s timeout, so every call is also cut at TURN_BUDGET_MS from the start of the request.
export const maxDuration = 60;
const TURN_BUDGET_MS = 50_000;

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

export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    enforceRateLimit(`chat:${ctx.user.id}`);
    const data = input.parse(await jsonBody(req));
    const group = await requireGroup(ctx, data.group_id);
    await requireNoActiveTest(ctx);
    const deadlineAt = Date.now() + TURN_BUDGET_MS;
    const askedAt = new Date().toISOString();
    // History is read through RLS from rows only the server writes, so the client cannot invent tutor turns.
    const recent = await ctx.db.from("tutor_messages").select("role,content,response_type,citations")
      .eq("group_id", data.group_id).eq("student_id", ctx.user.id)
      .order("created_at", { ascending: false }).limit(12);
    checkDb(recent.error);
    const history = trimHistory((recent.data ?? []).reverse());
    const result = await withLlm(group, ctx.user.id, (llm) => tutor(ctx, data, { ...llm, deadlineAt }, history), () => noAiTutor(ctx, data));
    const admin = createAdminClient();
    const saved = await admin.from("tutor_messages").insert([
      { group_id: data.group_id, student_id: ctx.user.id, role: "user", content: data.image ? `${data.question} [ảnh]` : data.question, created_at: askedAt },
      { group_id: data.group_id, student_id: ctx.user.id, role: "assistant", content: result.answer.slice(0, 6000),
        response_type: result.type, citations: result.citations },
    ], { defaultToNull: false }); // a bulk insert would otherwise send NULL for keys one row omits (created_at, citations)
    checkDb(saved.error);
    const log = await admin.from("activity_events").insert({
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
    return {
      type: result.type,
      answer: result.answer,
      citations: result.citations,
      escalation_id: result.escalation_id,
      // Only search steps reach the client: escalation reasons and tool details stay server-side.
      trace: result.trace?.filter((step) => step.action === "search"),
      cards: result.cards,
    };
  });
}
