import { z } from "zod";
import { checkDb, jsonBody, requireGroup, requireNoActiveTest, respond, session } from "@/lib/api";
import { EXPLAIN_STYLES, loadMemory } from "@/lib/ai/mewmew";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const input = z.object({ group_id: z.string().uuid(), explain_style: z.enum(EXPLAIN_STYLES), use_weak_points: z.boolean() }).strict();

/** M9-02c: the student's own settings. Weak points are computed by code; a client cannot send them. */
export function PUT(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    enforceRateLimit(`mewmew-memory:${ctx.user.id}`, { limit: 10 });
    const { group_id, explain_style, use_weak_points } = input.parse(await jsonBody(req));
    await requireGroup(ctx, group_id);
    await requireNoActiveTest(ctx);
    const saved = await createAdminClient().from("student_memory").upsert({
      group_id, student_id: ctx.user.id, explain_style, use_weak_points, updated_at: new Date().toISOString(),
      ...(!use_weak_points && { weak_points: [], weak_points_at: null }), // null: computed again as soon as it is switched on
    });
    checkDb(saved.error);
    return loadMemory(ctx, group_id);
  });
}
