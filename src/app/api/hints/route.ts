import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireGroup, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";

const hint = z.object({
  group_id: z.string().uuid(), body: z.string().trim().min(1).max(500),
  material_id: z.string().uuid().optional(), question_id: z.string().uuid().optional(),
}).strict().refine((v) => !(v.material_id && v.question_id), { path: ["question_id"] });

/** M9-02b: written with the teacher's own client, so RLS checks the class, the material and the question once more. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const input = hint.parse(await jsonBody(req));
    await requireGroup(ctx, input.group_id);
    const result = await ctx.db.from("lesson_hints").insert({ ...input, author_id: ctx.user.id }).select("id").single();
    checkDb(result.error);
    return result.data;
  });
}

export function DELETE(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const { id } = z.object({ id: z.string().uuid() }).strict().parse(await jsonBody(req));
    const result = await ctx.db.from("lesson_hints").delete().eq("id", id).select("id");
    checkDb(result.error);
    if (!result.data?.length) throw new HttpError(404, vi.hints.notFound); // also a hint of another teacher (RLS)
    return { ok: true };
  });
}
