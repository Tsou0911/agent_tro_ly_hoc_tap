import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireGroup, requireNoActiveTest, respond, session } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { vi } from "@/lib/i18n/vi";

const input = z.object({ material_id: z.string().uuid() }).strict();

/** The student finished a material (M6-05): unlocks the materials that list it as prerequisite (material_visible, M6-03). */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const { material_id } = input.parse(await jsonBody(req));
    await requireNoActiveTest(ctx); // before the read: material_visible hides every material during an exam
    // materials_read is material_visible: unreleased, locked or other-group materials come back as no row.
    const material = await ctx.db.from("materials").select("id,group_id").eq("id", material_id).maybeSingle();
    checkDb(material.error);
    if (!material.data) throw new HttpError(403, vi.api.forbidden);
    await requireGroup(ctx, material.data.group_id);
    // Rule 2: written by the server after the checks above; a repeat keeps the first completed_at.
    const saved = await createAdminClient().from("material_completions").upsert(
      { material_id, group_id: material.data.group_id, student_id: ctx.user.id },
      { onConflict: "material_id,student_id", ignoreDuplicates: true },
    );
    checkDb(saved.error);
    return { material_id, completed: true };
  });
}
