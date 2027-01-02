import { z } from "zod";
import { checkDb, jsonBody, requireGroup, requireNoActiveTest, respond, session } from "@/lib/api";
import { mondayInVietnam } from "@/lib/learning-data";
import { addDays, isPlanItemDone, planWeek, vnDate, type PlanItem } from "@/lib/progress/planner";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const input = z.object({ group_id: z.string().uuid(), minutes_per_day: z.number().int().min(5).max(240) }).strict();

/** M8-11: (re)builds the student's plan from today to Sunday. Days already past keep their items. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const data = input.parse(await jsonBody(req));
    await requireGroup(ctx, data.group_id);
    await requireNoActiveTest(ctx);
    enforceRateLimit(`plan:${ctx.user.id}`, { limit: 10 });
    const weekStart = mondayInVietnam();
    const today = vnDate(Date.now());
    // The student's own client: RLS and my_materials only show their mastery and the materials released to them.
    const [mastery, materials, planned, events] = await Promise.all([
      ctx.db.from("skill_mastery").select("skill,mastery_prob").eq("group_id", data.group_id).eq("student_id", ctx.user.id),
      ctx.db.rpc("my_materials", { p_group_id: data.group_id }),
      ctx.db.from("study_plan_items").select("day,skill,minutes,material_id").eq("group_id", data.group_id).eq("student_id", ctx.user.id)
        .eq("week_start", weekStart).eq("day", today).limit(1),
      ctx.db.from("activity_events").select("event_type,created_at").eq("group_id", data.group_id).eq("student_id", ctx.user.id)
        .gte("created_at", `${today}T00:00:00+07:00`),
    ]);
    checkDb(mastery.error ?? materials.error ?? planned.error ?? events.error);
    // Today's work is already done: the new plan starts tomorrow, or it would take the finished item away.
    const completed = new Set((materials.data ?? []).filter((m) => m.completed).map((m) => m.id));
    const doneToday = (planned.data ?? []).find((item) => isPlanItemDone(item as PlanItem, events.data ?? [], completed));
    const from = doneToday ? addDays(today, 1) : today;
    const items = planWeek({
      weekStart, today: from, minutesPerDay: data.minutes_per_day,
      mastery: Object.fromEntries((mastery.data ?? []).map((m) => [m.skill, Number(m.mastery_prob)])),
      materials: (materials.data ?? []).filter((m) => m.unlocked && !m.completed),
    });
    const admin = createAdminClient();
    // shortcut: delete + insert is not one transaction; a failed insert leaves the rest of the week empty until the student retries.
    const cleared = await admin.from("study_plan_items").delete()
      .eq("group_id", data.group_id).eq("student_id", ctx.user.id).eq("week_start", weekStart).gte("day", from);
    checkDb(cleared.error);
    if (items.length > 0) {
      const saved = await admin.from("study_plan_items")
        .insert(items.map((item) => ({ ...item, group_id: data.group_id, student_id: ctx.user.id, week_start: weekStart })));
      checkDb(saved.error);
    }
    return { week_start: weekStart, items: doneToday ? [doneToday, ...items] : items };
  });
}
