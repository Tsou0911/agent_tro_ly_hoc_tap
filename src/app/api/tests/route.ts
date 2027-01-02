import { z } from "zod";
import { checkDb, HttpError, jsonBody, reportFailure, requireGroup, respond, session, type Session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { requireExamAccess, SEB_KEY_RE } from "@/lib/exam/seb";
import { createAdminClient } from "@/lib/supabase/admin";

const uuid = z.string().uuid();
/** gap_fill key: a JSON array with one non-empty answer per blank (graded per blank, M7-02). */
const isBlankKey = (value: string) => {
  try {
    const blanks: unknown = JSON.parse(value);
    return Array.isArray(blanks) && blanks.length > 0 && blanks.every((b) => typeof b === "string" && b.trim() !== "");
  } catch {
    return false;
  }
};
const question = z.object({
  question_type: z.enum(["mcq", "short_answer", "essay", "gap_fill", "reading", "listening", "speaking"]),
  prompt: z.string().trim().min(1).max(4000),
  options: z.array(z.string().trim().min(1).max(1000)).max(12).default([]),
  correct_answer: z.string().trim().max(2000).default(""),
  rubric: z.string().trim().max(4000).default(""),
  points: z.number().positive().max(1000),
  /** 1-based position in `sections` (M7-03). */
  section: z.number().int().min(1).max(20).optional(),
}).strict().refine(q => {
  if (q.question_type === "essay" || q.question_type === "speaking") return true;
  if (!q.correct_answer) return false;
  if (q.question_type === "gap_fill") return isBlankKey(q.correct_answer);
  const byOption = q.question_type === "mcq" || ((q.question_type === "reading" || q.question_type === "listening") && q.options.length > 0);
  return !byOption || (q.options.length >= 2 && new Set(q.options).size === q.options.length && q.options.includes(q.correct_answer));
});
const section = z.object({
  title: z.string().trim().min(1).max(200),
  time_limit_mins: z.number().int().min(1).max(1440).optional(),
  passage: z.string().trim().max(20000).optional(),
  // <group>/<uuid>.(mp3|wav), as POST /api/tests/audio returns it: no "..", no other group's folder.
  audio_path: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp3|wav)$/).optional(),
  max_plays: z.number().int().min(1).max(5).optional(),
}).strict();
const exam = z.object({
  group_id: uuid,
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000).default(""),
  due_date: z.string().datetime({ offset: true }).nullish(),
  time_limit_mins: z.number().int().min(1).max(1440).nullish(),
  is_published: z.boolean().default(true),
  questions: z.array(question).min(1).max(80),
  sections: z.array(section).max(20).default([]),
  shuffle_questions: z.boolean().default(false),
  shuffle_options: z.boolean().default(false),
  lockdown: z.enum(["off", "web", "strict"]).default("off"),
  violation_policy: z.enum(["log", "warn", "lock", "submit"]).default("warn"),
  max_violations: z.number().int().min(1).max(100).default(3),
  seb_config_key: z.string().trim().toLowerCase().regex(SEB_KEY_RE).optional(),
}).strict()
  .refine(e => e.lockdown !== "strict" || !!e.seb_config_key, { path: ["seb_config_key"], message: vi.tests.exam.sebKeyInvalid })
  .refine(e => e.questions.every(q => !q.section || q.section <= e.sections.length), { path: ["questions"] })
  // Students reach a section only through its questions: a recording or passage without one would never be shown.
  .refine(e => e.sections.every((s, i) => (!s.audio_path && !s.passage) || e.questions.some(q => q.section === i + 1)), { path: ["sections"], message: vi.tests.exam.sectionEmpty })
  .refine(e => e.sections.every(s => !s.audio_path || s.audio_path.startsWith(`${e.group_id}/`)), { path: ["sections"] });
const submission = z.object({
  test_id: uuid,
  answers: z.record(uuid, z.string().max(10000)).refine(obj => Object.keys(obj).length <= 80),
}).strict();
const grade = z.object({ id: uuid, teacher_score: z.number().min(0).max(100) }).strict();
/** due_date: a new one for a draft whose date has passed; without it the saved date stays. */
const publish = z.object({ test_id: uuid, is_published: z.literal(true), due_date: z.string().datetime({ offset: true }).optional() }).strict();

const fixKey = z.object({ question_id: uuid, correct_answer: z.string().trim().min(1).max(2000) }).strict();
const remove = z.object({ test_id: uuid }).strict();

/** The teacher's own test, else 404/403. */
async function requireOwnTest(ctx: Session, id: string) {
  const test = await ctx.db.from("tests").select("id,group_id").eq("id", id).maybeSingle();
  checkDb(test.error);
  if (!test.data) throw new HttpError(404, vi.api.notFound);
  await requireGroup(ctx, test.data.group_id);
}

/** Nobody can start a test after its due date, and the whole class would be listed as late. */
function requireFutureDue(due: string | null | undefined) {
  if (due && Date.parse(due) <= Date.now()) throw new HttpError(400, vi.tests.exam.duePast);
}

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
    // M8-04 audit: the old student "begin" action is gone; tests are taken through /api/exam (one timer per test).
    const ctx = await session();
    const payload = await jsonBody(req);
    if (ctx.role !== "teacher") throw new HttpError(403, vi.api.roleForbidden);
    const input = exam.parse(payload);
    await requireGroup(ctx, input.group_id);
    if (input.is_published) requireFutureDue(input.due_date);
    const result = await ctx.db.rpc("create_test_with_questions", {
      p_group_id: input.group_id,
      p_title: input.title,
      p_description: input.description,
      p_due_date: input.due_date ?? null,
      p_time_limit_mins: input.time_limit_mins ?? null,
      p_is_published: input.is_published,
      p_questions: input.questions,
      p_sections: input.sections,
      p_settings: {
        shuffle_questions: input.shuffle_questions, shuffle_options: input.shuffle_options,
        lockdown: input.lockdown, violation_policy: input.violation_policy, max_violations: input.max_violations,
      },
    });
    checkDb(result.error);
    if (input.lockdown === "strict" && input.seb_config_key && result.data) {
      // shortcut: two writes; if this one fails the strict test exists without a key and refuses every student until a teacher re-creates it.
      const key = await createAdminClient().from("test_seb_keys").insert({ test_id: result.data, config_key: input.seb_config_key });
      checkDb(key.error);
    }
    return { id: result.data };
  });
}

export function PUT(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const input = submission.parse(await jsonBody(req));
    await requireExamAccess(req, ctx, { testId: input.test_id });
    // SEC-01: service role for the student, after the SEB and consent checks above.
    const result = await createAdminClient().rpc("submit_test", {
      p_test_id: input.test_id, p_answers: input.answers, p_student_id: ctx.user.id,
    });
    checkDb(result.error);
    return { id: result.data };
  });
}

export function PATCH(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const input = z.union([grade, publish, fixKey]).parse(await jsonBody(req));
    if ("question_id" in input) {
      const question = await ctx.db.from("test_questions").select("test_id").eq("id", input.question_id).maybeSingle();
      checkDb(question.error);
      if (!question.data) throw new HttpError(404, vi.api.notFound);
      await requireOwnTest(ctx, question.data.test_id);
      const fixed = await ctx.db.rpc("fix_answer_key", { p_question_id: input.question_id, p_correct_answer: input.correct_answer });
      checkDb(fixed.error);
      return { rescored: fixed.data };
    }
    if ("test_id" in input) {
      const testRow = await ctx.db
        .from("tests")
        .select("id,group_id,due_date,is_published")
        .eq("id", input.test_id)
        .maybeSingle();
      checkDb(testRow.error);
      if (!testRow.data) throw new HttpError(404, vi.api.notFound);
      await requireGroup(ctx, testRow.data.group_id);
      // Only a draft may move: students plan by the date of an open test.
      const due_date = testRow.data.is_published ? undefined : input.due_date;
      requireFutureDue(due_date ?? testRow.data.due_date);
      // Teachers may only write is_published themselves; the class was checked above.
      const published = await (due_date ? createAdminClient() : ctx.db)
        .from("tests")
        .update({ is_published: true, ...(due_date && { due_date }) })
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

/** Only a test nobody has started (delete_test refuses the rest). */
export function DELETE(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const input = remove.parse(await jsonBody(req));
    await requireOwnTest(ctx, input.test_id);
    const deleted = await ctx.db.rpc("delete_test", { p_test_id: input.test_id });
    checkDb(deleted.error);
    if (deleted.data?.length) {
      // The test is gone already: a file left behind is reported, not shown as a failed deletion.
      const files = await createAdminClient().storage.from("exam-audio").remove(deleted.data);
      if (files.error) await reportFailure(files.error);
    }
    return { id: input.test_id };
  });
}
