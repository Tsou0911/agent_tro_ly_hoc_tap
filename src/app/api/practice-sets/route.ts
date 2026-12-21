import { z } from "zod";
import { checkDb, HttpError, jsonBody, readAll, requireGroup, respond, session, type Session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { withLlm } from "@/lib/llm/resolve";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  draftPracticeKeywords,
  draftPracticeQuestions,
  MAX_PRACTICE_KEYWORDS,
  MAX_PRACTICE_QUESTIONS,
  sourcesForPart,
  type PracticeKeywordItem,
  type PracticeQuestionItem,
  type PracticeQuestionWithAnswer,
} from "@/lib/ai/practice-set";
import type { Json, PracticeSetKind, PracticeSetStatus } from "@/types/database";

export const maxDuration = 60;

const kindSchema = z.enum(["questions", "keywords"]);
const statusSchema = z.enum(["draft", "published"]);

const querySchema = z.object({ group_id: z.string().uuid(), material_id: z.string().uuid() }).strict();

const generateSchema = z.object({
  group_id: z.string().uuid(),
  material_id: z.string().uuid(),
  kind: kindSchema,
  part: z.number().int().min(0).max(50).default(0),
}).strict();

const itemIdSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{1,40}$/);

const questionPutItem = z.object({
  id: itemIdSchema,
  question_type: z.enum(["mcq", "short_answer"]),
  prompt: z.string().trim().min(1).max(2000),
  options: z.array(z.string().trim().max(300)).max(6).default([]),
  answer: z.string().trim().min(1).max(500),
  chunk_index: z.number().int().min(0).max(100_000),
}).strict();

const keywordPutItem = z.object({
  id: itemIdSchema,
  term: z.string().trim().min(1).max(120),
  meaning_vi: z.string().trim().min(1).max(200),
  chunk_index: z.number().int().min(0).max(100_000),
}).strict();

const putQuestionsSchema = z.object({
  group_id: z.string().uuid(),
  material_id: z.string().uuid(),
  kind: z.literal("questions"),
  status: statusSchema,
  items: z.array(questionPutItem).max(MAX_PRACTICE_QUESTIONS),
}).strict();

const putKeywordsSchema = z.object({
  group_id: z.string().uuid(),
  material_id: z.string().uuid(),
  kind: z.literal("keywords"),
  status: statusSchema,
  items: z.array(keywordPutItem).max(MAX_PRACTICE_KEYWORDS),
}).strict();

const putSchema = z.discriminatedUnion("kind", [putQuestionsSchema, putKeywordsSchema]);

const deleteSchema = z.object({
  group_id: z.string().uuid(),
  material_id: z.string().uuid(),
  kind: kindSchema,
}).strict();

async function requireMaterial(ctx: Session, groupId: string, materialId: string) {
  const res = await ctx.db.from("materials").select("id,title").eq("id", materialId).eq("group_id", groupId).maybeSingle();
  checkDb(res.error);
  if (!res.data) throw new HttpError(404, vi.api.notFound);
  return res.data;
}

function formatTeacherSet(row: {
  id: string; kind: PracticeSetKind; status: PracticeSetStatus; items: Json; answers: Json; updated_at: string;
}) {
  if (row.kind === "questions") {
    const rawItems = Array.isArray(row.items) ? (row.items as PracticeQuestionItem[]) : [];
    const answers = row.answers && typeof row.answers === "object" && !Array.isArray(row.answers)
      ? (row.answers as Record<string, string>)
      : {};
    const items: PracticeQuestionWithAnswer[] = rawItems.map((item) => ({
      ...item,
      answer: typeof answers[item.id] === "string" ? answers[item.id] : "",
    }));
    return { id: row.id, kind: row.kind, status: row.status, items, updated_at: row.updated_at };
  }
  const items = Array.isArray(row.items) ? (row.items as PracticeKeywordItem[]) : [];
  return { id: row.id, kind: row.kind, status: row.status, items, updated_at: row.updated_at };
}

/** M9-03 B: teacher reads both practice sets (with answers) and part count for one material. 0 tokens. */
export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const { group_id, material_id } = querySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
    await requireGroup(ctx, group_id);
    await requireMaterial(ctx, group_id, material_id);
    const admin = createAdminClient();
    const [setsRes, chunks] = await Promise.all([
      admin.from("practice_sets").select("id,kind,status,items,answers,updated_at")
        .eq("group_id", group_id).eq("material_id", material_id),
      readAll((from, to) => ctx.db.from("material_chunks").select("id,chunk_index,content,page")
        .eq("group_id", group_id).eq("material_id", material_id).order("chunk_index").range(from, to)),
    ]);
    checkDb(setsRes.error);
    const rows = setsRes.data ?? [];
    const qRow = rows.find((r) => r.kind === "questions");
    const kRow = rows.find((r) => r.kind === "keywords");
    const { partCount } = sourcesForPart(chunks, material_id, "", 0);
    return {
      partCount,
      questions: qRow ? formatTeacherSet(qRow) : null,
      keywords: kRow ? formatTeacherSet(kRow) : null,
    };
  });
}

/** M9-03 B: teacher generates questions or keywords for one part and appends to draft. 1 SMART call. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    enforceRateLimit(`practice-set:${ctx.user.id}`, { limit: 5, windowMs: 60_000 });
    const input = generateSchema.parse(await jsonBody(req));
    const group = await requireGroup(ctx, input.group_id);
    const material = await requireMaterial(ctx, input.group_id, input.material_id);

    const admin = createAdminClient();
    const existingRes = await admin.from("practice_sets").select("id,items,answers")
      .eq("group_id", input.group_id).eq("material_id", input.material_id).eq("kind", input.kind).maybeSingle();
    checkDb(existingRes.error);

    const existingItems = Array.isArray(existingRes.data?.items) ? existingRes.data.items : [];
    const existingAnswers = existingRes.data?.answers && typeof existingRes.data.answers === "object" && !Array.isArray(existingRes.data.answers)
      ? { ...(existingRes.data.answers as Record<string, string>) }
      : {};
    const max = input.kind === "questions" ? MAX_PRACTICE_QUESTIONS : MAX_PRACTICE_KEYWORDS;
    const remaining = max - existingItems.length;
    if (remaining <= 0) throw new HttpError(409, vi.practiceSets.setFull, "SET_FULL");

    const chunks = await readAll((from, to) => ctx.db.from("material_chunks").select("id,chunk_index,content,page")
      .eq("group_id", input.group_id).eq("material_id", input.material_id).order("chunk_index").range(from, to));
    const { sources } = sourcesForPart(chunks, input.material_id, material.title, input.part);
    if (!sources.length) throw new HttpError(404, vi.api.notFound);

    if (input.kind === "questions") {
      const current = existingItems as PracticeQuestionItem[];
      const drafted = await withLlm(
        group,
        ctx.user.id,
        (llm) => draftPracticeQuestions(llm, sources, {
          language: group.language,
          remaining,
          existingIds: current.map((q) => q.id),
        }),
        () => { throw new HttpError(422, vi.practiceSets.noAi, "NO_AI"); },
      );
      const mergedItems = [...current, ...drafted.items];
      const mergedAnswers = { ...existingAnswers, ...drafted.answers };
      const saved = await admin.from("practice_sets").upsert({
        group_id: input.group_id,
        material_id: input.material_id,
        kind: "questions",
        status: "draft",
        items: mergedItems as unknown as Json,
        answers: mergedAnswers as unknown as Json,
        updated_at: new Date().toISOString(),
      }, { onConflict: "material_id,kind" }).select("id,kind,status,items,answers,updated_at").single();
      checkDb(saved.error);
      if (!saved.data) throw new HttpError(500, vi.api.queryFailed);
      return { set: formatTeacherSet(saved.data), added: drafted.items.length, dropped: drafted.dropped };
    }

    const current = existingItems as PracticeKeywordItem[];
    const drafted = await withLlm(
      group,
      ctx.user.id,
      (llm) => draftPracticeKeywords(llm, sources, {
        language: group.language,
        remaining,
        existingTerms: current.map((k) => k.term),
        existingIds: current.map((k) => k.id),
      }),
      () => { throw new HttpError(422, vi.practiceSets.noAi, "NO_AI"); },
    );
    const mergedItems = [...current, ...drafted.items];
    const saved = await admin.from("practice_sets").upsert({
      group_id: input.group_id,
      material_id: input.material_id,
      kind: "keywords",
      status: "draft",
      items: mergedItems as unknown as Json,
      answers: {},
      updated_at: new Date().toISOString(),
    }, { onConflict: "material_id,kind" }).select("id,kind,status,items,answers,updated_at").single();
    checkDb(saved.error);
    if (!saved.data) throw new HttpError(500, vi.api.queryFailed);
    return { set: formatTeacherSet(saved.data), added: drafted.items.length, dropped: drafted.dropped };
  });
}

/** M9-03 B: teacher saves edited items and sets draft/published status. 0 tokens. */
export function PUT(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const input = putSchema.parse(await jsonBody(req));
    await requireGroup(ctx, input.group_id);
    await requireMaterial(ctx, input.group_id, input.material_id);

    if (input.status === "published" && input.items.length === 0) {
      throw new HttpError(400, vi.practiceSets.publishEmpty);
    }

    const seenIds = new Set<string>();
    for (const item of input.items) {
      if (seenIds.has(item.id)) throw new HttpError(400, vi.api.invalidData);
      seenIds.add(item.id);
    }

    let items: Json;
    let answers: Json = {};
    if (input.kind === "questions") {
      const storedItems: PracticeQuestionItem[] = [];
      const storedAnswers: Record<string, string> = {};
      for (const q of input.items) {
        if (q.question_type === "mcq") {
          const opts = q.options.map((o) => o.trim()).filter(Boolean);
          if (opts.length < 2 || opts.length > 6 || opts.some((o) => o.includes("\n")) || new Set(opts).size !== opts.length || !opts.includes(q.answer)) {
            throw new HttpError(400, vi.practiceSets.invalidMcq);
          }
          storedItems.push({ id: q.id, question_type: "mcq", prompt: q.prompt, options: opts, chunk_index: q.chunk_index });
        } else {
          storedItems.push({ id: q.id, question_type: "short_answer", prompt: q.prompt, options: [], chunk_index: q.chunk_index });
        }
        storedAnswers[q.id] = q.answer;
      }
      items = storedItems as unknown as Json;
      answers = storedAnswers as unknown as Json;
    } else {
      items = input.items as unknown as Json;
    }

    const admin = createAdminClient();
    const saved = await admin.from("practice_sets").upsert({
      group_id: input.group_id,
      material_id: input.material_id,
      kind: input.kind,
      status: input.status,
      items,
      answers,
      updated_at: new Date().toISOString(),
    }, { onConflict: "material_id,kind" }).select("id,kind,status,items,answers,updated_at").single();
    checkDb(saved.error);
    if (!saved.data) throw new HttpError(500, vi.api.queryFailed);
    return { set: formatTeacherSet(saved.data) };
  });
}

/** M9-03 B: teacher deletes one practice set. 0 tokens. */
export function DELETE(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const input = deleteSchema.parse(await jsonBody(req));
    await requireGroup(ctx, input.group_id);
    await requireMaterial(ctx, input.group_id, input.material_id);
    const admin = createAdminClient();
    const del = await admin.from("practice_sets").delete()
      .eq("group_id", input.group_id).eq("material_id", input.material_id).eq("kind", input.kind);
    checkDb(del.error);
    return { deleted: true };
  });
}
