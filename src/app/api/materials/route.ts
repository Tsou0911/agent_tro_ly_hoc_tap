import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireGroup, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { createsCycle } from "@/lib/materials";
import { createAdminClient } from "@/lib/supabase/admin";

const input = z.object({
  group_id: z.string().uuid(),
  material_id: z.string().uuid(),
  release_at: z.string().datetime({ offset: true }).nullable(),
  prerequisite_id: z.string().uuid().nullable(),
}).strict();

/** M6-06: the owning teacher sets when a material opens and which material must be finished first. */
export function PATCH(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const change = input.parse(await jsonBody(req));
    await requireGroup(ctx, change.group_id);
    const rows = await ctx.db.from("materials").select("id,prerequisite_id").eq("group_id", change.group_id);
    checkDb(rows.error);
    const materials = rows.data ?? [];
    if (!materials.some((m) => m.id === change.material_id)) throw new HttpError(404, vi.api.notFound);
    if (change.prerequisite_id && (change.prerequisite_id === change.material_id || !materials.some((m) => m.id === change.prerequisite_id))) {
      throw new HttpError(400, vi.materialRelease.prerequisiteInvalid);
    }
    if (createsCycle(materials, change.material_id, change.prerequisite_id)) {
      throw new HttpError(409, vi.materialRelease.prerequisiteCycle, "PREREQUISITE_CYCLE");
    }
    // No update policy on materials for authenticated: the server writes after the ownership check (as DELETE does).
    const saved = await createAdminClient().from("materials")
      .update({ release_at: change.release_at, prerequisite_id: change.prerequisite_id })
      .eq("id", change.material_id).eq("group_id", change.group_id);
    checkDb(saved.error);
    return { material_id: change.material_id, release_at: change.release_at, prerequisite_id: change.prerequisite_id };
  });
}
