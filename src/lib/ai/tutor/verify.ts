import { checkDb, HttpError, type Session } from "../../api";
import { vi } from "../../i18n/vi";
import type { SourceAnswer } from "../../llm/schemas";
import type { Chunk } from "../../rag/retriever";

export type Citation = { title: string; chunkIndex: number };
type Retrieved = Pick<Chunk, "id" | "content">;
const INLINE_LABEL = /\[\s*(?:nguồn|source)\s*:/iu;

export type GroundedCheck =
  | { ok: true; answer: string; citations: Citation[] }
  | { ok: false; reason: "unknown_source" | "inline_label" | "changed" | "empty" };

/** Agent-loop variant of verifyGroundedAnswer: reports why an answer fails instead of throwing. */
export async function checkGroundedAnswer(
  ctx: Session,
  groupId: string,
  parts: SourceAnswer["parts"],
  observed: Retrieved[],
): Promise<GroundedCheck> {
  if (parts.length === 0) return { ok: false, reason: "empty" };
  if (parts.some((part) => part.source_ids.some((id) => !observed.some((chunk) => chunk.id === id)))) {
    return { ok: false, reason: "unknown_source" };
  }
  if (parts.some((part) => INLINE_LABEL.test(part.text))) return { ok: false, reason: "inline_label" };
  try {
    return { ok: true, ...(await verifyGroundedAnswer(ctx, groupId, { parts }, observed)) };
  } catch (error) {
    if (error instanceof HttpError && error.status === 409) return { ok: false, reason: "changed" };
    throw error;
  }
}

export async function verifyGroundedAnswer(
  ctx: Session,
  groupId: string,
  result: SourceAnswer,
  retrieved: Retrieved[],
): Promise<{ answer: string; citations: Citation[] }> {
  if (result.parts.length === 0) {
    throw new HttpError(502, vi.ai.citationUnverified);
  }
  const ids = [...new Set(result.parts.flatMap((part) => part.source_ids))];
  if (
    ids.some((id) => !retrieved.some((chunk) => chunk.id === id)) ||
    result.parts.some((p) => INLINE_LABEL.test(p.text))
  ) {
    throw new HttpError(422, vi.ai.citationOutside);
  }
  const chunks = await ctx.db
    .from("material_chunks")
    .select("id,material_id,chunk_index,content")
    .eq("group_id", groupId)
    .in("id", ids);
  checkDb(chunks.error);
  const rows = chunks.data ?? [];
  if (
    rows.length !== ids.length ||
    rows.some((row) => row.content !== retrieved.find((c) => c.id === row.id)?.content)
  ) {
    throw new HttpError(409, vi.ai.materialsChanged);
  }
  const materials = await ctx.db
    .from("materials")
    .select("id,title")
    .eq("group_id", groupId)
    .in("id", [...new Set(rows.map((c) => c.material_id))]);
  checkDb(materials.error);

  const metaById = new Map(
    rows.map((c) => {
      const title = materials.data?.find((m) => m.id === c.material_id)?.title;
      if (!title) throw new HttpError(409, vi.ai.chunkMaterialMissing);
      return [
        c.id,
        {
          title,
          chunkIndex: c.chunk_index,
          label: vi.ai.sourceLabel(title, c.chunk_index),
        },
      ];
    }),
  );

  const answer = result.parts
    .map((part) => `${part.text} ${[...new Set(part.source_ids)].map((id) => metaById.get(id)?.label).join(" ")}`)
    .join("\n\n");

  const seen = new Set<string>();
  const citations: Citation[] = [];
  for (const id of ids) {
    const meta = metaById.get(id);
    if (!meta) continue;
    const key = `${meta.title}::${meta.chunkIndex}`;
    if (!seen.has(key)) {
      seen.add(key);
      citations.push({ title: meta.title, chunkIndex: meta.chunkIndex });
    }
  }

  return { answer, citations };
}
