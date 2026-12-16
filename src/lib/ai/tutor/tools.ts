import { checkDb, type Session } from "../../api";
import { retrieve } from "../../rag/retriever";

export type ObservedChunk = { id: string; title: string; chunk_index: number; content: string };
export type Observation = { tool: "search"; query: string; chunks: ObservedChunk[] };

/** Agent `search` tool: ranked chunks from retrieve() with their material titles. */
export async function runSearch(ctx: Session, groupId: string, query: string): Promise<Observation> {
  const chunks = await retrieve(ctx, groupId, query);
  if (chunks.length === 0) return { tool: "search", query, chunks: [] };
  const materials = await ctx.db
    .from("materials")
    .select("id,title")
    .eq("group_id", groupId)
    .in("id", [...new Set(chunks.map((chunk) => chunk.material_id))]);
  checkDb(materials.error);
  const titles = new Map((materials.data ?? []).map((m) => [m.id, m.title]));
  return {
    tool: "search",
    query,
    chunks: chunks.map(({ id, material_id, chunk_index, content }) => ({
      id, title: titles.get(material_id) ?? "", chunk_index, content,
    })),
  };
}
