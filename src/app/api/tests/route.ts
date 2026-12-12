import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireGroup, respond, session, type Session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";

const uuid = z.string().uuid();
const question = z.object({
  question_type: z.enum(["mcq", "short_answer", "essay"]),
  prompt: z.string().trim().min(1).max(4000),
  options: z.array(z.string().trim().min(1).max(1000)).max(12).default([]),
  correct_answer: z.string().trim().max(2000).default(""),
  rubric: z.string().trim().max(4000).default(""),
  points: z.number().positive().max(1000),
}).strict().refine(q => {
  if (q.question_type === "essay") return true;
  if (!q.correct_answer) return false;
  return q.question_type !== "mcq" || (q.options.length >= 2 && new Set(q.options).size === q.options.length && q.options.includes(q.correct_answer));
});
const exam = z.object({
  group_id: uuid,
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000).default(""),
  due_date: z.string().datetime({ offset: true }).nullish(),
  time_limit_mins: z.number().int().min(1).max(1440).nullish(),
  is_published: z.boolean().default(true),
  questions: z.array(question).min(1).max(80),
}).strict();
const begin = z.object({ action: z.literal("begin"), test_id: uuid }).strict();
const submission = z.object({
  test_id: uuid,
  answers: z.record(uuid, z.string().max(10000)).refine(obj => Object.keys(obj).length <= 80),
}).strict();
const grade = z.object({ id: uuid, teacher_score: z.number().min(0).max(100) }).strict();
const publish = z.object({ test_id: uuid, is_published: z.literal(true) }).strict();

async function questions(ctx: Session, id: string) {
  const result = await ctx.db.rpc("list_test_questions", { p_test_id: id });
  checkDb(result.error);
  return (result.data ?? []).map(row => ({
    id: row.id,
    test_id: row.test_id,
    order_index: row.order_index,
    question_type: row.question_type,
    prompt: row.prompt,
    options: row.options,
    points: row.points,
  }));
}

export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session();
    const params = new URL(req.url).searchParams;
    const id = params.get("test_id");
    if (id !== null) return { questions: await questions(ctx, uuid.parse(id)) };
    const groupId = params.get("group_id");
    if (groupId !== null) {
      const parsedGroupId = uuid.parse(groupId);
      await requireGroup(ctx, parsedGroupId);
      let scoped = ctx.db.from("tests").select("*").eq("group_id", parsedGroupId);
      if (ctx.role === "student") scoped = scoped.eq("is_published", true);
      const filtered = await scoped.order("created_at", { ascending: false });
      checkDb(filtered.error);
      return { tests: filtered.data };
    }
    let query = ctx.db.from("tests").select("*");
    if (ctx.role === "student") query = query.eq("is_published", true);
    const result = await query.order("created_at", { ascending: false });
    checkDb(result.error);
    return { tests: result.data };
  });
}

export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session();
    const payload = await jsonBody(req);
    const isBegin =
      typeof payload === "object" &&
      payload !== null &&
      "action" in payload &&
      (payload as { action?: unknown }).action === "begin";
    if (isBegin) {
      if (ctx.role !== "student") throw new HttpError(403, vi.api.roleForbidden);
      const start = begin.parse(payload);
      const id = start.test_id;
      const result = await ctx.db.rpc("begin_test", { p_test_id: id });
      checkDb(result.error);
      return { deadline: result.data, questions: await questions(ctx, id) };
    }
    if (ctx.role !== "teacher") throw new HttpError(403, vi.api.roleForbidden);
    const input = exam.parse(payload);
    await requireGroup(ctx, input.group_id);
    const result = await ctx.db.rpc("create_test_with_questions", {
      p_group_id: input.group_id,
      p_title: input.title,
      p_description: input.description,
      p_due_date: input.due_date ?? null,
      p_time_limit_mins: input.time_limit_mins ?? null,
      p_is_published: input.is_published,
      p_questions: input.questions,
    });
    checkDb(result.error);
    return { id: result.data };
  });
}

export function PUT(req: Request) {
  return respond(async () => {
    const { db } = await session("student");
    const input = submission.parse(await jsonBody(req));
    const result = await db.rpc("submit_test", { p_test_id: input.test_id, p_answers: input.answers });
    checkDb(result.error);
    return { id: result.data };
  });
}

export function PATCH(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const input = z.union([grade, publish]).parse(await jsonBody(req));
    if ("test_id" in input) {
      const testRow = await ctx.db
        .from("tests")
        .select("id,group_id")
        .eq("id", input.test_id)
        .maybeSingle();
      checkDb(testRow.error);
      if (!testRow.data) throw new HttpError(404, vi.api.notFound);
      await requireGroup(ctx, testRow.data.group_id);
      const published = await ctx.db
        .from("tests")
        .update({ is_published: true })
        .eq("id", input.test_id)
        .eq("group_id", testRow.data.group_id)
        .select("id")
        .single();
      checkDb(published.error);
      return published.data;
    }
    const attempt = await ctx.db
      .from("test_attempts")
      .select("id,test_id")
      .eq("id", input.id)
      .maybeSingle();
    checkDb(attempt.error);
    if (!attempt.data) throw new HttpError(404, vi.api.notFound);
    const testRow = await ctx.db
      .from("tests")
      .select("id,group_id")
      .eq("id", attempt.data.test_id)
      .maybeSingle();
    checkDb(testRow.error);
    if (!testRow.data) throw new HttpError(404, vi.api.notFound);
    await requireGroup(ctx, testRow.data.group_id);
    const result = await ctx.db.rpc("grade_attempt", { p_attempt_id: input.id, p_score: input.teacher_score });
    checkDb(result.error);
    return { id: input.id };
  });
}
