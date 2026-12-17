import { z } from "zod";
import { checkDb, HttpError, requireGroup, respond, session } from "@/lib/api";
import { weeklyCommentary } from "@/lib/ai/weekly-report";
import { vi } from "@/lib/i18n/vi";
import { mondayInVietnam } from "@/lib/learning-data";
import { withLlm } from "@/lib/llm/resolve";
import { enforceRateLimit } from "@/lib/rate-limit";
import { weekOf, weeklyReport } from "@/lib/progress/weekly-report";

// One SMART call with a 30 s timeout and one retry (Vercel default is lower).
export const maxDuration = 60;

const query = z.object({
  group_id: z.string().uuid(),
  week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => weekOf(d) !== null).optional(),
}).strict();

// Same facts → same commentary: a reload must not spend the group's trial cap again (audit LOW).
// shortcut: per-instance memory, lost on cold start; move to a table if teachers reload across instances a lot.
const commentaryCache = new Map<string, string[]>();
const CACHE_MAX = 200;

const PAGE = 1000; // PostgREST max-rows: one read never returns more

/** Every row of a growing table (practice, attempts, events): pages until a short page, so a big class is never cut. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const result = await page(from, from + PAGE - 1);
    checkDb(result.error);
    rows.push(...(result.data ?? []));
    if ((result.data?.length ?? 0) < PAGE) return rows;
  }
}

/** C-30: weekly class report for the group's teacher. Facts are code; the LLM only comments on them. */
export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    enforceRateLimit(`report:${ctx.user.id}`, { limit: 6 });
    const params = new URL(req.url).searchParams;
    const input = query.parse({ group_id: params.get("group_id"), week: params.get("week") || undefined });
    const group = await requireGroup(ctx, input.group_id);
    const week = weekOf(input.week ?? mondayInVietnam())!;
    const iso = (ms: number) => new Date(ms).toISOString();
    const db = ctx.db;

    const [members, aims, tests, escalations, events, mastery] = await Promise.all([
      db.from("memberships").select("student_id,joined_at").eq("group_id", group.id).eq("status", "active"),
      db.from("aims").select("*").eq("group_id", group.id).lte("start_date", week.end).gte("end_date", week.start),
      db.from("tests").select("id").eq("group_id", group.id),
      db.from("escalations").select("created_at,answered_at").eq("group_id", group.id)
        .or(`created_at.gte."${iso(week.fromMs)}",answered_at.gte."${iso(week.fromMs)}"`).lt("created_at", iso(week.toMs)),
      readAll((a, b) => db.from("activity_events").select("id,student_id,created_at").eq("group_id", group.id)
        .gte("created_at", iso(week.fromMs)).lt("created_at", iso(week.toMs)).order("id").range(a, b)),
      db.from("skill_mastery").select("skill,mastery_prob").eq("group_id", group.id),
    ]);
    for (const result of [members, aims, tests, escalations, mastery]) checkDb(result.error);

    // Aims are measured over their whole window, so attempts and practice start at the earliest aim start.
    const firstDay = (aims.data ?? []).reduce((min, aim) => (aim.start_date < min ? aim.start_date : min), week.start);
    const from = Date.parse(`${firstDay}T00:00:00+07:00`);
    const testIds = (tests.data ?? []).map((t) => t.id);
    const [attempts, practice] = await Promise.all([
      testIds.length
        ? readAll((a, b) => db.from("test_attempts").select("id,student_id,status,auto_score,teacher_score,submitted_at").in("test_id", testIds)
          .gte("submitted_at", iso(from)).lt("submitted_at", iso(week.toMs)).order("id").range(a, b))
        : [],
      readAll((a, b) => db.from("practice_sessions").select("id,student_id,mode,duration_seconds,created_at").eq("group_id", group.id)
        .gte("created_at", iso(from)).lt("created_at", iso(week.toMs)).order("id").range(a, b)),
    ]);

    const { facts, inactiveStudentIds } = weeklyReport({
      week: week.start,
      now: Date.now(),
      members: members.data ?? [],
      aims: aims.data ?? [],
      attempts,
      practice,
      escalations: escalations.data ?? [],
      events,
      mastery: mastery.data ?? [],
    });

    const names = inactiveStudentIds.length
      ? await db.from("profiles").select("id,full_name").in("id", inactiveStudentIds)
      : { data: [], error: null };
    checkDb(names.error);
    const inactive = inactiveStudentIds.map((id) => ({
      id, name: names.data?.find((p) => p.id === id)?.full_name || vi.teacherGroups.unnamedStudent,
    }));

    // No-AI mode or a failing model still returns the facts; only the commentary is missing.
    let noAi = false;
    let aiError: string | null = null;
    let commentary: string[] | null = null;
    const cacheKey = `${group.id}:${JSON.stringify(facts)}`;
    try {
      commentary = commentaryCache.get(cacheKey) ?? await withLlm(group, null, (llm) => weeklyCommentary(llm, facts), () => {
        noAi = true;
        return null;
      });
      if (commentary) {
        if (commentaryCache.size >= CACHE_MAX) commentaryCache.delete(commentaryCache.keys().next().value!);
        commentaryCache.set(cacheKey, commentary);
      }
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      aiError = err.message;
    }
    return { facts, inactive, commentary, no_ai: noAi, ai_error: aiError };
  });
}
