import { z } from "zod";
import { checkDb, requireGroup, respond, session } from "@/lib/api";
import { contentInsights } from "@/lib/progress/insights";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const DAY_MS = 86_400_000;
// shortcut: reads at most 5,000 tutor answers per 7 days; page with .range() if one class ever asks more.
const MAX_TURNS = 5000;

/** M8-12: which material chunks the tutor cited most in the last 7 days, for the class teacher only. */
export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    enforceRateLimit(`insights:${ctx.user.id}`, { limit: 20 });
    const groupId = z.string().uuid().parse(new URL(req.url).searchParams.get("group_id"));
    const group = await requireGroup(ctx, groupId);
    const members = await ctx.db.from("memberships").select("student_id", { count: "exact", head: true })
      .eq("group_id", group.id).eq("status", "active");
    checkDb(members.error);
    // tutor_messages RLS lets only the student read their own turns; ownership was checked above.
    const turns = await createAdminClient().from("tutor_messages").select("student_id,response_type,citations")
      .eq("group_id", group.id).eq("role", "assistant")
      .gte("created_at", new Date(Date.now() - 7 * DAY_MS).toISOString())
      .order("created_at", { ascending: false }).limit(MAX_TURNS);
    checkDb(turns.error);
    return contentInsights(turns.data ?? [], members.count ?? 0);
  });
}
