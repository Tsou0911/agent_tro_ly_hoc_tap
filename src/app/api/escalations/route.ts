import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireGroup, requireNoActiveTest, respond, session } from "@/lib/api";
import { waitingQuestion } from "@/lib/ai/tutor/escalate";
import { vi } from "@/lib/i18n/vi";

const uuid = z.string().uuid();
const question = z.object({
  group_id: uuid,
  question: z.string().trim().min(1).max(4000),
  ai_context: z.string().max(8000).default(""),
}).strict();
const reply = z.object({
  id: uuid,
  teacher_reply: z.string().trim().min(1).max(5000),
}).strict();

export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session();
    await requireNoActiveTest(ctx);
    const groupId = new URL(req.url).searchParams.get("group_id");
    if (groupId !== null) {
      const parsedGroupId = uuid.parse(groupId);
      await requireGroup(ctx, parsedGroupId);
      let scoped = ctx.db.from("escalations").select("*").eq("group_id", parsedGroupId);
      if (ctx.role === "student") scoped = scoped.eq("student_id", ctx.user.id);
      const filtered = await scoped.order("created_at", { ascending: false });
      checkDb(filtered.error);
      return { escalations: filtered.data };
    }
    let query = ctx.db.from("escalations").select("*");
    if (ctx.role === "student") query = query.eq("student_id", ctx.user.id);
    const result = await query.order("created_at", { ascending: false });
    checkDb(result.error);
    return { escalations: result.data };
  });
}

export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    await requireNoActiveTest(ctx);
    const input = question.parse(await jsonBody(req));
    await requireGroup(ctx, input.group_id);
    const waiting = await waitingQuestion(ctx, input.group_id, input.question);
    if (waiting) return { id: waiting };
    const result = await ctx.db
      .from("escalations")
      .insert({ ...input, student_id: ctx.user.id })
      .select("id")
      .single();
    checkDb(result.error);
    return result.data;
  });
}

export function PATCH(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const input = reply.parse(await jsonBody(req));
    const existing = await ctx.db
      .from("escalations")
      .select("id,group_id,status")
      .eq("id", input.id)
      .maybeSingle();
    checkDb(existing.error);
    if (!existing.data) throw new HttpError(404, vi.api.notFound);
    await requireGroup(ctx, existing.data.group_id);
    const result = await ctx.db
      .from("escalations")
      .update({
        teacher_reply: input.teacher_reply,
        status: "answered",
        answered_at: new Date().toISOString(),
      })
      .eq("id", input.id)
      .eq("group_id", existing.data.group_id)
      // A second tab must not replace the reply the student already has.
      .eq("status", "open")
      .select("id")
      .maybeSingle();
    checkDb(result.error);
    if (!result.data) throw new HttpError(409, vi.api.alreadyAnswered);
    return result.data;
  });
}
