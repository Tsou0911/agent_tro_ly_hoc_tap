import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireGroup, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MembershipStatus } from "@/types/database";

const input = z.object({
  group_id: z.string().uuid(),
  student_id: z.string().uuid(),
  status: z.enum(["active", "removed"]),
}).strict();

// Approve: pending → active. Reject or remove: pending | active → removed (the row stays, so a rejoin is pending again).
const allowedFrom: Record<"active" | "removed", MembershipStatus[]> = { active: ["pending"], removed: ["pending", "active"] };

/** M6-02: the owning teacher approves, rejects or removes a member. Server client only after the ownership check. */
export function PATCH(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const change = input.parse(await jsonBody(req));
    await requireGroup(ctx, change.group_id);
    const result = await createAdminClient().from("memberships")
      // Approval is when the class starts for the student: tests due while waiting are not late.
      .update({ status: change.status, ...(change.status === "active" && { joined_at: new Date().toISOString() }) })
      .eq("group_id", change.group_id)
      .eq("student_id", change.student_id)
      .in("status", allowedFrom[change.status])
      .select("student_id,status")
      .maybeSingle();
    checkDb(result.error);
    if (!result.data) throw new HttpError(404, vi.groups.errors.memberNotFound);
    return result.data;
  });
}
