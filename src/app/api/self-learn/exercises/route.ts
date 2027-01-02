import { z } from "zod";
import { checkDb, HttpError, readAll, requireNoActiveTest, respond, session, type Session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { DEFAULT_DRAW, drawExam } from "@/lib/exercise/draw";
import { isDue } from "@/lib/exercise/memory";
import { loadTrack, trackSchema } from "@/lib/exercise/practice";
import { selfLearnLanguageSchema } from "@/lib/exercise/schemas";

const part = { language: selfLearnLanguageSchema, track: trackSchema };
const querySchema = z.union([
  z.object({ retry: z.string().uuid() }).strict(),
  z.object({ ...part, item_id: z.string().uuid() }).strict(),
  z.object({ ...part, level: z.string().max(12), collection: z.string().max(60), topic: z.string().max(120) }).strict(),
  z.object({ ...part, review: z.enum(["due", "mistakes"]) }).strict(),
]);
/** Ids go into the request address of the database, so a review reads only the ones it may ask. */
const REVIEW_POOL = 60;
/** Places kept for due questions, so a student with many mistakes still meets the lessons that are due. */
const DUE_PLACES = 5;

async function readQuestions(ctx: Session, ids: string[]) {
  const rows = [];
  for (let i = 0; i < ids.length; i += 100) {
    const res = await ctx.db
      .from("questions")
      .select("id,knowledge_item_id,language,display_level,question_type,order_index,prompt_vi,prompt_target,passage,audio_url,options,points,version")
      .eq("domain", "self_learning").eq("status", "verified")
      .in("id", ids.slice(i, i + 100)).order("order_index");
    checkDb(res.error);
    rows.push(...(res.data ?? []));
  }
  return rows.map((q) => ({ ...q, options: q.options as string[] })); // checked: jsonb array
}

/**
 * Draws the exercise of a grammar lesson, a vocabulary deck or a review (0 LLM calls). `retry` reshuffles an own attempt (S2-06).
 * Never queries learning_private.question_answers (Rule 3). Enforces exam lock (423).
 */
export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    await requireNoActiveTest(ctx);
    const query = querySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
    const seed = crypto.randomUUID();

    if ("retry" in query) {
      const asked = await readAll((from, to) => ctx.db
        .from("exercise_responses").select("question_id")
        .eq("attempt_id", query.retry).eq("domain", "self_learning").eq("student_id", ctx.user.id)
        .order("question_id").range(from, to));
      const pool = await readQuestions(ctx, asked.map((r) => r.question_id));
      if (pool.length === 0) throw new HttpError(404, vi.api.notFound);
      return { questions: drawExam(seed, pool, new Map(), pool.length), unseen_left: null };
    }

    const { items, questions, memory, mistakes, lastSeen } = await loadTrack(ctx, query.language, query.track);

    if ("review" in query) {
      const now = Date.now();
      const missed = new Set(mistakes.map((a) => a.question_id));
      const seenAt = (id: string) => lastSeen.get(id) ?? "";
      const due = query.review === "mistakes" ? [] : questions
        .filter((q) => !missed.has(q.id) && q.knowledge_item_id && isDue(memory.get(q.knowledge_item_id) ?? null, now))
        .map((q) => q.id)
        .sort((a, b) => (seenAt(a) < seenAt(b) ? -1 : 1))
        .slice(0, REVIEW_POOL);
      // Newest first, so the end holds the mistakes that waited longest: each round moves on to other ones.
      const wrong = new Set([...missed].slice(-(DEFAULT_DRAW - Math.min(due.length, DUE_PLACES))));
      const pool = await readQuestions(ctx, [...wrong, ...due]);
      const again = drawExam(seed, pool.filter((q) => wrong.has(q.id)), lastSeen);
      const rest = again.length < DEFAULT_DRAW ? drawExam(seed, pool.filter((q) => !wrong.has(q.id)), lastSeen, DEFAULT_DRAW - again.length) : [];
      return { questions: [...again, ...rest], unseen_left: null };
    }

    const inDeck = "item_id" in query
      ? new Set([query.item_id])
      : new Set(items.filter((i) => i.display_level === query.level && i.collection === query.collection && i.topic === query.topic).map((i) => i.id));
    const ids = questions
      .filter((q) => (q.knowledge_item_id
        ? inDeck.has(q.knowledge_item_id)
        : !("item_id" in query) && query.collection === "" && q.display_level === query.level && inDeck.size > 0))
      .map((q) => q.id);
    if (ids.length === 0) throw new HttpError(404, vi.api.notFound);
    const drawn = drawExam(seed, await readQuestions(ctx, ids), lastSeen);
    const asked = new Set(drawn.map((q) => q.id));
    return { questions: drawn, unseen_left: ids.filter((id) => !lastSeen.has(id) && !asked.has(id)).length };
  });
}
