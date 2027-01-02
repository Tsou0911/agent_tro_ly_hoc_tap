import { z } from "zod";
import { checkDb, HttpError, readAll, requireGroup, requireNoActiveTest, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { passageParts } from "@/lib/rag/passage";

const query = z.object({ group_id: z.string().uuid(), material_id: z.string().uuid() }).strict();

/** M9-03: the text of one released material for reading practice. No LLM. RLS (material_visible) decides; every refusal is the same 404. */
export function GET(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    const { group_id, material_id } = query.parse(Object.fromEntries(new URL(req.url).searchParams));
    await requireGroup(ctx, group_id);
    await requireNoActiveTest(ctx);
    const [material, rows] = await Promise.all([
      ctx.db.from("materials").select("title").eq("id", material_id).eq("group_id", group_id).maybeSingle(),
      readAll((from, to) => ctx.db.from("material_chunks").select("id,chunk_index,content,page")
        .eq("group_id", group_id).eq("material_id", material_id).order("chunk_index").range(from, to)),
    ]);
    checkDb(material.error);
    if (!material.data || rows.length === 0) throw new HttpError(404, vi.api.notFound);
    return {
      title: material.data.title,
      parts: passageParts(rows).map(({ text, chunks }) => ({ text, chunk_from: chunks[0].chunk_index, chunk_to: chunks[chunks.length - 1].chunk_index })),
    };
  });
}
