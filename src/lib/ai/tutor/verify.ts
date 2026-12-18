import { checkDb, HttpError, type Session } from "../../api";
import { vi } from "../../i18n/vi";
import { UNSPACED_SCRIPT } from "../../languages";
import { DATA_SOURCE_ID, type SourceAnswer } from "../../llm/schemas";
import type { Chunk } from "../../rag/retriever";
import { citationPlace, toCitation, type Citation } from "../../rag/citation";

export type { Citation };
type Retrieved = Pick<Chunk, "id" | "content">;
type Part = { text: string; source_ids: string[] };
type ChunkMeta = { citation: Citation; label: string };
/** A row of my_test_review: enough to spot an answer that reveals the key of a wrong item. */
export type ReviewItem = { options: unknown; my_answer: string | null; is_correct: boolean | null };

export const INLINE_LABEL = /\[\s*(?:nguồn|source)\s*:/iu;
/** Text that announces an answer ("đáp án đúng là …"), in the languages classes use most. */
export const STATES_ANSWER = new RegExp([
  "đáp\\s*án\\s*(?:đúng\\s*)?(?:là|:)", "(?:correct|right)\\s+answer\\s*(?:is|:)", "正确答案", "正確答案", "答案(?:是|：|:)", "正解", "정답",
  "(?:bonne|bonnes)\\s+réponses?", "réponse\\s+correcte", "respuesta\\s+correcta", "resposta\\s+(?:correta|certa)", "risposta\\s+(?:corretta|giusta)",
  "richtige\\s+antwort", "правильный\\s+ответ", "الإجابة\\s+الصحيحة", "คำตอบที่ถูก", "jawaban\\s+(?:yang\\s+)?benar",
].join("|"), "iu");
const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Title and label of each cited chunk, re-read through RLS; 409 when a chunk changed since it was retrieved. */
async function chunkMeta(ctx: Session, groupId: string, ids: string[], retrieved: Retrieved[]) {
  const meta = new Map<string, ChunkMeta>();
  if (ids.length === 0) return meta;
  const chunks = await ctx.db
    .from("material_chunks")
    .select("id,material_id,chunk_index,content,page,start_ms")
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
  for (const c of rows) {
    const title = materials.data?.find((m) => m.id === c.material_id)?.title;
    if (!title) throw new HttpError(409, vi.ai.chunkMaterialMissing);
    const citation = toCitation(title, c);
    meta.set(c.id, { citation, label: vi.ai.sourceLabel(title, c.chunk_index, citationPlace(citation)) });
  }
  return meta;
}

/** Joins parts with their source labels; citations follow first use, one per chunk, one for the student's data. */
function assemble(parts: Part[], meta: Map<string, ChunkMeta>) {
  const label = (id: string) => (DATA_SOURCE_ID.test(id) ? vi.ai.dataLabel : meta.get(id)?.label);
  const answer = parts
    .map((part) => `${part.text} ${[...new Set(part.source_ids)].map(label).join(" ")}`)
    .join("\n\n");
  const seen = new Set<string>();
  const citations: Citation[] = [];
  for (const id of new Set(parts.flatMap((part) => part.source_ids))) {
    const citation = DATA_SOURCE_ID.test(id) ? { title: vi.ai.yourData, chunkIndex: -1 } : meta.get(id)?.citation;
    if (!citation) continue;
    const key = `${citation.title}::${citation.chunkIndex}`;
    if (!seen.has(key)) {
      seen.add(key);
      citations.push(citation);
    }
  }
  return { answer, citations };
}

/**
 * True when text names an option the student did not pick on a wrong item: any mention for options of 3+ characters,
 * and for 1–2 character options ("A", "B") only next to a claim such as "đáp án đúng là".
 * Chinese, Japanese, Thai… have no word boundaries: 2+ characters count anywhere, a single one (で is also inside です)
 * only in quotes or brackets or next to such a claim.
 */
export function mentionsHiddenOption(text: string, review: ReviewItem[]) {
  const claim = STATES_ANSWER.test(text);
  return review.some((item) => item.is_correct === false && Array.isArray(item.options) && item.options.some((option) =>
    typeof option === "string" && option.trim() !== "" && option !== item.my_answer && (UNSPACED_SCRIPT.test(option)
      ? (claim || [...option.trim()].length >= 2 ? text.includes(option.trim()) : new RegExp(`[「『“"'‘(（《]${escapeRegex(option.trim())}[」』”"'’)）》]`, "u").test(text))
      : (claim || option.trim().length >= 3) && new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegex(option.trim())}(?:$|[^\\p{L}\\p{N}])`, "iu").test(text))));
}

export type GroundedCheck =
  | { ok: true; answer: string; citations: Citation[] }
  | { ok: false; reason: "unknown_source" | "inline_label" | "changed" | "empty" | "no_material" | "answer_leak" };

/**
 * Agent-loop variant of verifyGroundedAnswer: reports why an answer fails instead of throwing.
 * `data:*` ids count only if a tool returned them this turn; explaining a graded attempt still needs a chunk.
 */
export async function checkGroundedAnswer(
  ctx: Session,
  groupId: string,
  parts: Part[],
  observed: Retrieved[],
  data: { ids: Set<string>; review?: ReviewItem[] } = { ids: new Set() },
): Promise<GroundedCheck> {
  if (parts.length === 0) return { ok: false, reason: "empty" };
  const ids = [...new Set(parts.flatMap((part) => part.source_ids))];
  if (ids.some((id) => (DATA_SOURCE_ID.test(id) ? !data.ids.has(id) : !observed.some((chunk) => chunk.id === id)))) {
    return { ok: false, reason: "unknown_source" };
  }
  if (parts.some((part) => INLINE_LABEL.test(part.text))) return { ok: false, reason: "inline_label" };
  const chunkIds = ids.filter((id) => !DATA_SOURCE_ID.test(id));
  if (ids.some((id) => id.startsWith("data:attempt:")) && chunkIds.length === 0) return { ok: false, reason: "no_material" };
  if (mentionsHiddenOption(parts.map((part) => part.text).join("\n"), data.review ?? [])) return { ok: false, reason: "answer_leak" };
  try {
    return { ok: true, ...assemble(parts, await chunkMeta(ctx, groupId, chunkIds, observed)) };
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
  return assemble(result.parts, await chunkMeta(ctx, groupId, ids, retrieved));
}
