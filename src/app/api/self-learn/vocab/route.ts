import { z } from "zod";
import { checkDb, HttpError, jsonBody, readAll, requireNoActiveTest, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { recall, replay } from "@/lib/exercise/memory";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const cardSchema = z.object({ item_id: z.string().uuid(), remembered: z.boolean() }).strict();

/** S2-15: the result of one vocabulary card. The server computes the new state; the page only says remembered or not. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    await requireNoActiveTest(ctx);
    enforceRateLimit(`self-learn-vocab:${ctx.user.id}`, { limit: 90 });
    const { item_id, remembered } = cardSchema.parse(await jsonBody(req));

    const [item, saved, answers] = await Promise.all([
      ctx.db.from("knowledge_items").select("id").eq("id", item_id).eq("domain", "self_learning").eq("status", "verified").eq("kind", "vocab").maybeSingle(),
      ctx.db.from("vocab_memory").select("box,reviewed_at").eq("student_id", ctx.user.id).eq("knowledge_item_id", item_id).maybeSingle(),
      readAll((from, to) => ctx.db
        .from("exercise_responses")
        .select("attempt_id,score_ratio,created_at,questions!inner(knowledge_item_id)")
        .eq("domain", "self_learning").eq("student_id", ctx.user.id).eq("questions.knowledge_item_id", item_id)
        .order("created_at").order("id").range(from, to)),
    ]);
    checkDb(item.error);
    checkDb(saved.error);
    if (!item.data) throw new HttpError(404, vi.api.notFound);

    const next = recall(replay(saved.data, answers), remembered, new Date().toISOString());
    const res = await createAdminClient()
      .from("vocab_memory")
      .upsert({ student_id: ctx.user.id, knowledge_item_id: item_id, box: next.box, reviewed_at: next.reviewed_at }, { onConflict: "student_id,knowledge_item_id" });
    checkDb(res.error);
    return next;
  });
}
