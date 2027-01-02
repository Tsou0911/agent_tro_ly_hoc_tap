import { z } from "zod";
import { checkDb, jsonBody, requireGroup, requireNoActiveTest, respond, session, type Session } from "@/lib/api";
import { hasQuestionBatch, isGreeting, isInjection, screenQuestion } from "@/lib/ai/guardrails";
import { clearStrikes, guardMessage, strike } from "@/lib/ai/message-guard";
import { askMewmew, loadHints, loadMemory, loadPassage, loadReviewQuestion, searchSources, type Memory, type MewmewAnswer } from "@/lib/ai/mewmew";
import { answerGate } from "@/lib/ai/tutor/answer-gate";
import { trimHistory } from "@/lib/ai/tutor/history";
import { vi } from "@/lib/i18n/vi";
import { withLlm } from "@/lib/llm/resolve";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MAX_PART_CHARS } from "@/lib/rag/passage";
import { createAdminClient } from "@/lib/supabase/admin";

// One LLM call with one JSON retry, cut at TURN_BUDGET_MS.
export const maxDuration = 60;
const TURN_BUDGET_MS = 50_000;

const uuid = z.string().uuid();
const mode = z.enum(["listening", "speaking", "writing", "reading"]);
const reviewContext = z.object({ kind: z.literal("review"), attempt_id: uuid, question_id: uuid }).strict();
const practiceContext = z.object({
  kind: z.literal("practice"), session_id: uuid, mode, topic: z.string().trim().min(1).max(600), work: z.string().max(3500).default(""),
  pasted: z.string().max(MAX_PART_CHARS).optional(), material_id: uuid.optional(), chunk_index: z.number().int().nonnegative().optional(),
  keywords: z.array(z.string().trim().min(1).max(100)).max(20).optional(), note: z.string().max(2000).optional(),
}).strict();
const input = z.object({
  group_id: uuid, message: z.string().trim().min(1).max(2000),
  context: z.discriminatedUnion("kind", [reviewContext, practiceContext]),
}).strict().refine(({ context: c }) => c.kind === "review" || (!(c.material_id && c.pasted) && (c.chunk_index === undefined || Boolean(c.material_id))), { path: ["context"] });
const historyQuery = z.discriminatedUnion("kind", [
  reviewContext.extend({ group_id: uuid }),
  z.object({ kind: z.literal("practice"), group_id: uuid, session_id: uuid, mode, material_id: uuid.optional() }).strict(),
]);

type Input = z.infer<typeof input>;
type Group = Awaited<ReturnType<typeof requireGroup>>;
type Reply = { type: MewmewAnswer["type"] | "chat" | "refused" | "split" | "no_ai"; answer: string; question: string; citations: MewmewAnswer["citations"] };
type KeyParts = { kind: "review"; attempt_id: string; question_id: string } | { kind: "practice"; mode: string; session_id: string; material_id?: string };

/** One exercise, one conversation. A class material keeps its conversation over practice sessions. */
const contextKey = (c: KeyParts) =>
  c.kind === "review" ? `review:${c.attempt_id}:${c.question_id}` : `practice:${c.mode}:${c.material_id ?? c.session_id}`;

/** Last rows of one conversation through RLS (own rows, active member, no exam running), newest first. */
function conversation(ctx: Session, groupId: string, key: string, limit: number) {
  return ctx.db.from("mewmew_messages").select("id,role,content,response_type,citations,created_at")
    .eq("group_id", groupId).eq("student_id", ctx.user.id).eq("context_key", key)
    .order("created_at", { ascending: false }).limit(limit);
}

export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const query = historyQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
    await requireGroup(ctx, query.group_id);
    await requireNoActiveTest(ctx);
    const rows = await conversation(ctx, query.group_id, contextKey(query), 30);
    checkDb(rows.error);
    return { messages: (rows.data ?? []).reverse() };
  });
}

const fixed = (type: Reply["type"], answer: string): Reply => ({ type, answer, question: "", citations: [] });

/** Replies code can settle: no LLM call, no daily share. */
function screen(message: string): Reply | null {
  if (isGreeting(message)) return fixed("chat", vi.mewmew.chat);
  const screened = screenQuestion(message);
  if (screened) return fixed(screened.type, vi.mewmew[screened.type]);
  return hasQuestionBatch(message) ? fixed("split", vi.mewmew.split) : null;
}

const materialsOf = (sources: { material_id: string }[]) => [...new Set(sources.map((source) => source.material_id))];

async function ask(ctx: Session, group: Group, { message, context }: Input, key: string, deadlineAt: number): Promise<Reply> {
  const recent = await conversation(ctx, group.id, key, 12);
  checkDb(recent.error);
  // Source labels are dropped: a model that copies one into its text fails the citation check.
  const history = trimHistory((recent.data ?? []).reverse().map((row) => ({ ...row, content: row.content.replace(/\s*\[(?:Nguồn:|Mẹo của)[^\]]*\]/gu, "") })));
  // "Cho thêm ví dụ" finds nothing by itself: the question before it and the exercise say about what. The search reads only
  // the first 20 words, so the student's own words go first.
  const search = (about: string) =>
    searchSources(ctx, group.id, [message, history.findLast((turn) => turn.role === "user")?.content ?? "", about].join("\n"));
  let memory: Promise<Memory | null> | undefined; // read only once an LLM call is allowed; withLlm may try a second key
  const run = (turn: Omit<Parameters<typeof askMewmew>[2], "group" | "message" | "history" | "memory">) =>
    withLlm<Reply>(group, ctx.user.id, async (llm) => {
      memory ??= loadMemory(ctx, group.id).catch(() => null); // nice to have, never a reason to fail the answer
      return askMewmew(ctx, { ...llm, deadlineAt }, { group, message, history, memory: await memory, ...turn });
    }, () => fixed("no_ai", vi.mewmew.noAi));

  if (context.kind === "review") {
    const review = await loadReviewQuestion(ctx, group.id, context.attempt_id, context.question_id);
    const sources = await search(review.prompt);
    const hints = await loadHints(ctx, group.id, materialsOf(sources), context.question_id);
    return sources.length || hints.length ? run({ sources, hints, review, gate: review.is_correct === false && !(Array.isArray(review.options) && review.options.length) ? answerGate(ctx.user.id, context.attempt_id, context.question_id) : undefined }) : fixed("no_source", vi.mewmew.noSource);
  }
  // The student's own words next to the exercise; one that tries to give orders is left out, the question still gets its answer.
  const own = (text = "") => (isInjection(text) ? "" : text);
  const { topic, pasted = "" } = context;
  const [work, note] = [own(context.work), own(context.note)];
  const rawKeywords = (context.keywords ?? []).filter((word) => !isInjection(word));
  const keywords = isInjection(rawKeywords.join(" ")) ? [] : rawKeywords;
  const sources = context.material_id ? await loadPassage(ctx, group.id, context.material_id, context.chunk_index) : await search(`${work.slice(-120)}\n${topic}`);
  const hints = await loadHints(ctx, group.id, context.material_id ? [context.material_id] : materialsOf(sources));
  return run({ sources, hints, practice: { mode: context.mode, topic, work, pasted, keywords, note } });
}

/** Best effort: the student already waited for (and paid a daily share for) the reply. Only the words of both sides are kept. */
async function save(ctx: Session, data: Input, key: string, askedAt: string, reply: Reply) {
  const { type } = reply;
  if (type === "split" || type === "no_ai") return; // a pasted test, or nothing worth remembering
  const admin = createAdminClient();
  const owner = { group_id: data.group_id, student_id: ctx.user.id };
  const saved = await admin.from("mewmew_messages").insert([
    { ...owner, context_key: key, role: "user", content: data.message, created_at: askedAt },
    // Same clock for both rows, the reply always later: the pair must never be read back in the wrong order.
    { ...owner, created_at: new Date(Math.max(Date.now(), Date.parse(askedAt) + 1)).toISOString(), context_key: key, role: "assistant", content: [reply.answer, reply.question].filter(Boolean).join("\n\n").slice(0, 4000), response_type: type, citations: reply.citations },
  ], { defaultToNull: false }); // see /api/chat: a bulk insert would otherwise send NULL for keys one row omits
  if (saved.error) {
    console.warn(`mewmew history not saved: ${saved.error.code}`);
    if (saved.error.code === "P0001") return; // the daily cap on stored messages; the event below has none
  }
  if (type !== "answer" && type !== "no_source") return;
  // Its own event type: doc_question would tick off "Đọc" in the weekly plan.
  const log = await admin.from("activity_events").insert({
    ...owner, event_type: "mewmew_question", numeric_value: 1, metadata: { context: data.context.kind, response_type: type },
  });
  if (log.error) console.warn(`mewmew event not saved: ${log.error.code}`);
}

export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const guardKey = `mewmew:${ctx.user.id}`;
    enforceRateLimit(guardKey, { limit: 6, windowMs: 60_000 });
    const data = input.parse(await jsonBody(req));
    const group = await requireGroup(ctx, data.group_id);
    await requireNoActiveTest(ctx);
    const deadlineAt = Date.now() + TURN_BUDGET_MS;
    const askedAt = new Date().toISOString();
    const key = contextKey(data.context);
    const guard = guardMessage(guardKey, data.message, { scope: JSON.stringify([key, data.context]) });
    try {
      const reply = screen(data.message) ?? await ask(ctx, group, data, key, deadlineAt);
      await save(ctx, data, key, askedAt, reply);
      if (reply.type === "offtopic") strike(guardKey);
      else if (reply.type === "answer" || reply.type === "no_source") clearStrikes(guardKey);
      // No AI this time (used up or down): asking again later is not spam. Strikes and the rate limit stay.
      if (reply.type === "no_ai") guard.release();
      return reply;
    } catch (error) {
      guard.release();
      throw error;
    }
  });
}
