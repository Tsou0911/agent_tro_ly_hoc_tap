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
      db.from("activity_events").select("student_id,created_at").eq("group_id", group.id)
        .gte("created_at", iso(week.fromMs)).lt("created_at", iso(week.toMs)),
      db.from("skill_mastery").select("skill,mastery_prob").eq("group_id", group.id),
    ]);
    for (const result of [members, aims, tests, escalations, events, mastery]) checkDb(result.error);

    // Aims are measured over their whole window, so attempts and practice start at the earliest aim start.
    const firstDay = (aims.data ?? []).reduce((min, aim) => (aim.start_date < min ? aim.start_date : min), week.start);
    const from = Date.parse(`${firstDay}T00:00:00+07:00`);
    const testIds = (tests.data ?? []).map((t) => t.id);
    // shortcut: PostgREST caps each read at its max-rows (1000); split by student if a class ever exceeds it.
    const [attempts, practice] = await Promise.all([
      testIds.length
        ? db.from("test_attempts").select("student_id,status,auto_score,teacher_score,submitted_at").in("test_id", testIds)
          .gte("submitted_at", iso(from)).lt("submitted_at", iso(week.toMs))
        : Promise.resolve({ data: [], error: null }),
      db.from("practice_sessions").select("student_id,mode,duration_seconds,created_at").eq("group_id", group.id)
        .gte("created_at", iso(from)).lt("created_at", iso(week.toMs)),
    ]);
    checkDb(attempts.error);
    checkDb(practice.error);

    const { facts, inactiveStudentIds } = weeklyReport({
      week: week.start,
      now: Date.now(),
      members: members.data ?? [],
      aims: aims.data ?? [],
      attempts: attempts.data ?? [],
      practice: practice.data ?? [],
      escalations: escalations.data ?? [],
      events: events.data ?? [],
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
    try {
      commentary = await withLlm(group, null, (llm) => weeklyCommentary(llm, facts), () => {
        noAi = true;
        return null;
      });
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      aiError = err.message;
    }
    return { facts, inactive, commentary, no_ai: noAi, ai_error: aiError };
  });
}
