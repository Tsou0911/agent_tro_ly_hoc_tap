import { checkDb, HttpError, type Session } from "../api";
import { sourceAnswer, type SourceAnswer } from "../llm/schemas";
import type { Chunk } from "../rag/retriever";
import { requestsFinishedWork, socraticReply } from "../agent/guardrails";

export { requestsFinishedWork, socraticReply };

export type Citation = { title: string; chunkIndex: number };

export async function verifyGroundedAnswer(
  ctx: Session,
  groupId: string,
  result: SourceAnswer,
  retrieved: Chunk[],
): Promise<{ answer: string; citations: Citation[] }> {
  if (result.parts.length === 0) {
    throw new HttpError(502, "Chưa kiểm chứng được nguồn trích dẫn. Hãy thử diễn đạt lại câu hỏi.");
  }
  const ids = [...new Set(result.parts.flatMap((part) => part.source_ids))];
  if (
    ids.some((id) => !retrieved.some((chunk) => chunk.id === id)) ||
    result.parts.some((p) => /\[\s*(?:nguồn|source)\s*:/iu.test(p.text))
  ) {
    throw new HttpError(422, "Có trích dẫn ngoài các đoạn tài liệu được tìm thấy.");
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
    throw new HttpError(409, "Tài liệu đã thay đổi. Hãy gửi lại câu hỏi.");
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
      if (!title) throw new HttpError(409, "Không tìm thấy tài liệu của đoạn trích.");
      return [
        c.id,
        {
          title,
          chunkIndex: c.chunk_index,
          label: `[Nguồn: ${title} - Đoạn ${c.chunk_index}]`,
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

export async function verifyAnswer(ctx: Session, groupId: string, draft: string, retrieved: Chunk[]) {
  let result: SourceAnswer;
  try {
    result = sourceAnswer.parse(JSON.parse(draft));
  } catch {
    throw new HttpError(502, "Chưa kiểm chứng được nguồn trích dẫn. Hãy thử diễn đạt lại câu hỏi.");
  }
  const verified = await verifyGroundedAnswer(ctx, groupId, result, retrieved);
  return verified.answer;
}
