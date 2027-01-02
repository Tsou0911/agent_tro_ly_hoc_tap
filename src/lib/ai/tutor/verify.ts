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
  "đáp\\s*án\\s*(?:(?:đúng|chính\\s*xác|của\\s+câu\\s+(?:này|\\d+))\\s*)?(?:là|:)", "câu\\s*trả\\s*lời\\s*(?:đúng|chính\\s*xác)\\s*(?:là|:)", "chọn\\s+\\S+\\s+mới\\s+đúng",
  "(?:correct|right|the)\\s+answer\\s*(?:is|:)", "正确答案", "正確答案", "答案(?:是|：|:)", "(?<!不)正解", "정답(?!이\\s*아)",
  "(?<!pas\\s(?:la|une)\\s)(?:bonne|bonnes)\\s+réponses?", "réponse\\s+correcte", "respuesta\\s+correcta", "resposta\\s+(?:correta|certa)", "risposta\\s+(?:corretta|giusta)",
  "richtige\\s+antwort", "правильный\\s+ответ", "الإجابة\\s+الصحيحة", "คำตอบที่ถูก", "jawaban\\s+(?:yang\\s+)?benar",
].join("|"), "iu");
/** "A. don’t" and "don't" are the same option: quotes, spacing, Unicode form, the letter in front and a final stop do not count. */
const plain = (text: string) =>
  text.normalize("NFC").replace(/[’‘`]/g, "'").replace(/\s+/g, " ").trim().replace(/^[A-Ha-h][.)]\s+/, "").replace(/[.!?。]+$/, "");
const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * True when text gives a form of the word a wrong typed question asks to change: "studies", "has lived" for "___ (study)", "___ (live)".
 * The key is never read in a student's session, so this works from the question alone.
 * shortcut: irregular forms (go, went) and Vietnamese cues ("(quà lưu niệm)") are not recognised; that needs the key, compared inside the database.
 */
export function givesWordForm(said: string, items: { prompt: string; options: unknown; my_answer: string | null; is_correct: boolean | null }[]) {
  const text = spoken(said);
  return items.some((item) => item.is_correct === false && !(Array.isArray(item.options) && item.options.length)
    && [...item.prompt.matchAll(/\(\s*([a-z]{2,20})\s*\)/giu)].some(([, base]) => {
      const stem = base!.toLowerCase().replace(/(?<=..)[ey]$/, "");
      const forms = text.match(new RegExp(`(?<!\\p{L})${stem}(?:e?s|ies|e?d|ied|y?ing|e?n|\\p{L}(?:ed|ing))(?!\\p{L})`, "giu")) ?? [];
      const mine = spoken(item.my_answer ?? "").toLowerCase().split(/\s+/);
      return forms.some((form) => form.toLowerCase() !== base!.toLowerCase() && !mine.includes(form.toLowerCase()));
    }));
}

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

/** Markdown, "has + lived" and "doesn't" must not hide an option from a word-by-word comparison. */
const spoken = (text: string) => plain(text).replace(/[*`]+/g, "").replace(/\s*\+\s*/g, " ")
  .replace(/(?<=\p{L})n't(?!\p{L})/giu, " not").replace(/(?<=\p{L})'(ve|re|ll|m)(?!\p{L})/giu, (_, end: string) => ({ ve: " have", re: " are", ll: " will", m: " am" })[end.toLowerCase()]!);

/** What announces a one or two letter option, which is otherwise an ordinary word. */
const RECOMMENDS = "(?:[\"'“‘«]|(?:dùng|chọn|điền|thêm|phải là)\\s+(?:từ\\s+)?|(?:giới|mạo|trợ|liên)\\s+từ\\s+(?:(?:\\S+\\s+){0,4}là\\s+)?)";

/**
 * True when text names an option the student did not pick on a wrong item: any mention for options of 3+ characters,
 * and for 1–2 character options ("A", "on", "is") only next to a claim such as "đáp án đúng là", in quotes, or right
 * after words that recommend it ("dùng on", "giới từ on", "use on before"; "use a different word" is ordinary English).
 * The student's own choice may be quoted: "have worked" does not name the option "worked".
 * Chinese, Japanese, Thai… have no word boundaries: 2+ characters count anywhere, a single one (で is also inside です)
 * only in quotes or brackets, after a verb that recommends it, or next to such a claim.
 */
export function mentionsHiddenOption(said: string, review: ReviewItem[]) {
  const text = spoken(said);
  const claim = STATES_ANSWER.test(text);
  return review.some((item) => {
    if (item.is_correct !== false || !Array.isArray(item.options)) return false;
    const mine = spoken(item.my_answer ?? "").trim();
    const own = mine.length >= 3 ? [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(mine)}(?![\\p{L}\\p{N}])`, "giu"))].map((m) => [m.index, m.index + m[0].length] as const) : [];
    const found = (pattern: string, flags = "giu") => [...text.matchAll(new RegExp(pattern, flags))].some((m) => !own.some(([from, to]) => from <= m.index && m.index + m[0].length <= to));
    return item.options.map((o) => (typeof o === "string" ? spoken(o).trim() : "")).some((option) => {
      if (option === "" || option === mine) return false;
      const word = escapeRegex(option);
      if (UNSPACED_SCRIPT.test(option)) {
        return claim || [...option].length >= 2 ? found(word, "gu") : found(`(?<=[「『“"'‘(（《])${word}(?=[」』”"'’)）》])|(?<=(?:thêm|dùng|điền|chọn|trợ từ|用|填|选|選)\\s*)${word}`);
      }
      if (claim || option.length >= 3) {
        const short = /^(?:has|is) (.+)$/i.exec(option)?.[1]; // "She's lived"
        return found(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`) || (short !== undefined && found(`(?<=\\p{L})'s ${escapeRegex(short)}(?![\\p{L}\\p{N}])`));
      }
      return found(`(?<=(?<!\\p{L})${RECOMMENDS})${word}(?![\\p{L}\\p{N}])`)
        || found(`(?<=\\b(?:use|choose|takes?|preposition|article)\\s+)${word}(?=\\s*(?:$|[.,;:!?)]|(?:before|after|for|with|when|because|here|in|to|instead)\\b))`);
    });
  });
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
