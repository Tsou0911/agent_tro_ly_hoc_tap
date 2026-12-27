import { HttpError, type Session } from "../../api";
import { vi } from "../../i18n/vi";
import { completeJson, type LlmConfig } from "../../llm/client";
import { questionGroups, sourceAnswer, type QuestionGroupsOutput } from "../../llm/schemas";
import type { Chunk } from "../../rag/retriever";
import { groupQuestionsPrompt, teacherDraftPrompt, withLocalePrompt } from "../prompts";
import { checkGroundedAnswer, type Citation } from "../tutor/verify";

/** ai = LLM draft; excerpts = no-AI mode, closest passages verbatim; no_source = nothing to ground on, the teacher writes. */
export type ReplyDraft = { mode: "ai" | "excerpts" | "no_source"; draft: string; citations: Citation[] };
export type QuestionGroup = { label: string; escalation_ids: string[] };

export const MAX_GROUPED = 50;
const MAX_EXCERPTS = 2;
const EXCERPT_CHARS = 600;
const QUESTION_CHARS = 500;
const NO_SOURCE: ReplyDraft = { mode: "no_source", draft: "", citations: [] };

type Retrieved = Pick<Chunk, "id" | "content">;

/** Maps 1-based refs back to escalation ids, drops refs outside the input and repeats, then drops empty groups. */
export function sanitizeGroups(groups: QuestionGroupsOutput["groups"], ids: string[]): QuestionGroup[] {
  const left = new Set(ids);
  return groups.flatMap(({ label, refs }) => {
    const escalation_ids = refs.map((ref) => ids[ref - 1]).filter((id): id is string => id !== undefined && left.delete(id));
    return escalation_ids.length ? [{ label, escalation_ids }] : [];
  });
}

/** No-AI draft: the closest passages, labelled and checked by the same verifier as AI drafts. */
export async function excerptDraft(ctx: Session, groupId: string, chunks: Retrieved[]): Promise<ReplyDraft> {
  const parts = chunks.slice(0, MAX_EXCERPTS).map((c) => ({
    text: c.content.length > EXCERPT_CHARS ? `${c.content.slice(0, EXCERPT_CHARS).trimEnd()}…` : c.content,
    source_ids: [c.id],
  }));
  const checked = await checkGroundedAnswer(ctx, groupId, parts, chunks);
  return checked.ok ? { mode: "excerpts", draft: checked.answer, citations: checked.citations } : NO_SOURCE;
}

/** Grounded draft for the teacher to edit and send. It is never saved here: the teacher sends it with PATCH /api/escalations. */
export async function draftReply(
  ctx: Session,
  llm: LlmConfig,
  groupId: string,
  question: string,
  chunks: Retrieved[],
): Promise<ReplyDraft> {
  if (!chunks.length) return NO_SOURCE;
  const ids = new Set(chunks.map((c) => c.id));
  const cited = (p: { source_ids: string[] }) => p.source_ids.length > 0 && p.source_ids.every((id) => ids.has(id));
  // completeJson's single retry covers a reply without any well-cited part; beside one, an uncited line is just left out.
  const schema = sourceAnswer.refine((a) => a.parts.length === 0 || a.parts.some(cited));
  const result = await completeJson(llm, "SMART", [
    { role: "system", content: withLocalePrompt(teacherDraftPrompt) },
    { role: "user", content: JSON.stringify({ question, sources: chunks.map(({ id, content }) => ({ id, content })) }) },
  ], schema);
  const parts = result.parts.filter(cited);
  if (!parts.length) return NO_SOURCE;
  const checked = await checkGroundedAnswer(ctx, groupId, parts, chunks);
  if (!checked.ok) throw new HttpError(502, vi.teacherAssist.draftFailed);
  return { mode: "ai", draft: checked.answer, citations: checked.citations };
}

/** Groups open questions by topic; code, not the LLM, decides which ids are valid and that each appears once. */
export async function groupQuestions(llm: LlmConfig, items: { id: string; question: string }[]): Promise<QuestionGroup[]> {
  const list = items.slice(0, MAX_GROUPED);
  const result = await completeJson(llm, "FAST", [
    { role: "system", content: withLocalePrompt(groupQuestionsPrompt) },
    { role: "user", content: JSON.stringify({ questions: list.map((item, i) => ({ ref: i + 1, question: item.question.slice(0, QUESTION_CHARS) })) }) },
  ], questionGroups);
  return sanitizeGroups(result.groups, list.map((item) => item.id));
}
