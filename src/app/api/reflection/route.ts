import { z } from "zod";
import { checkDb, jsonBody, requireGroup, requireNoActiveTest, respond, session } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { mondayInVietnam } from "@/lib/learning-data";
import { withLlm } from "@/lib/llm/resolve";
import { enforceRateLimit } from "@/lib/rate-limit";
import { MAX_USER_TURNS, noAiReflect, reflect, reflectionFacts } from "@/lib/ai/reflector";

// LLM route: one JSON call plus one retry, each cut at TURN_BUDGET_MS from the start of the request.
export const maxDuration = 60;
const TURN_BUDGET_MS = 50_000;

const input = z.object({
  group_id: z.string().uuid(),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(1500) }).strict())
    .max(2 * MAX_USER_TURNS).default([]),
  message: z.string().trim().min(1).max(1000),
}).strict();

/** One turn of the weekly reflection chat (P1-02); on the last turn the result is saved to this week's weekly_reflections. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    enforceRateLimit(`reflection:${ctx.user.id}`, { limit: 6, windowMs: 60_000 });
    const data = input.parse(await jsonBody(req));
    const group = await requireGroup(ctx, data.group_id);
    await requireNoActiveTest(ctx);
    const week = mondayInVietnam();
    const deadlineAt = Date.now() + TURN_BUDGET_MS;
    // history comes from the client: it only ever reaches the LLM as data, never as instructions.
    const result = await withLlm(group, ctx.user.id,
      async (llm) => reflect({ ...llm, deadlineAt }, await reflectionFacts(ctx, data.group_id, week), data.history, data.message),
      () => noAiReflect(data.history, data.message));
    if (!result.done) return { reply: result.reply, done: false, no_ai: result.noAi };
    const fields: Partial<Record<"strengths" | "weaknesses" | "next_week_action", string>> = {};
    for (const key of ["strengths", "weaknesses", "next_week_action"] as const) if (result[key]) fields[key] = result[key];
    const before = await ctx.db.from("weekly_reflections").select("next_week_action")
      .eq("group_id", data.group_id).eq("student_id", ctx.user.id).eq("week_start", week).maybeSingle();
    checkDb(before.error);
    // Same RLS write as PUT /api/aims; plan_goals and fields the chat left empty keep their saved values.
    const saved = await ctx.db.from("weekly_reflections")
      .upsert({ group_id: data.group_id, student_id: ctx.user.id, week_start: week, ...fields }, { onConflict: "group_id,student_id,week_start" });
    checkDb(saved.error);
    // One event per week: finishing again (e.g. a replayed no-AI history) updates the row but logs nothing.
    if (before.data?.next_week_action) return { reply: result.reply, done: true, no_ai: result.noAi, ...fields };
    const log = await createAdminClient().from("activity_events").insert({
      group_id: data.group_id, student_id: ctx.user.id, event_type: "reflection_done", numeric_value: 1,
      metadata: { week_start: week, turns: data.history.filter((turn) => turn.role === "user").length + 1, no_ai: result.noAi },
    });
    checkDb(log.error);
    return { reply: result.reply, done: true, no_ai: result.noAi, ...fields };
  });
}
