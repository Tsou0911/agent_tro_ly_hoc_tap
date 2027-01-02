import { HttpError, type Session } from "../../api";
import { tutorPrompt, withLocalePrompt } from "../prompts";
import { completeJson, type LlmConfig } from "../../llm/client";
import { sourceAnswer } from "../../llm/schemas";
import type { Chunk } from "../../rag/retriever";
import type { HistoryTurn } from "./history";
import { verifyGroundedAnswer, type Citation } from "./verify";

export type GroundedTutorAnswer = {
  answer: string;
  citations: Citation[];
};

export type TutorAnswerOutcome =
  | { kind: "answer"; answer: string; citations: Citation[] }
  | { kind: "do_my_work"; reason: string }
  | { kind: "out_of_scope"; reason: string }
  | { kind: "practice_request"; reason: string }
  | { kind: "escalate"; reason: string; search?: string };

/** True when the text answers three or more numbered "(work / works)" exercises of the passages: a weak model does so despite the prompt. */
export function givesPracticeKey(text: string, chunks: Pick<Chunk, "content">[]): boolean {
  const answered = new Set<string>();
  let exercises = 0;
  const said = text.replace(/[*_"“”'‘’]/g, "").replace(/\s+/g, " ");
  for (const { content } of chunks) {
    for (const [, number, lead, options, rest] of content.matchAll(/(\d+)[.)]\s*([^\n()]*)\(([^()\n]*\/[^()\n]*)\)(?=([^\n]*))/g)) {
      // "1. Subject (he / she / it) + V-s" is a rule, not an exercise.
      if (options!.split("/").every((part) => /^(?:i|you|he|she|it|we|they)$/i.test(part.trim())) && (!rest!.trim() || rest!.includes("+"))) continue;
      exercises += 1;
      const escape = (part: string) => part.replace(/['‘’]/g, "").trim().replace(/\s+/g, " ").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const picks = options!.split("/").map(escape).filter(Boolean);
      // "3. works", "Câu 3 chọn works", "3 → works" or the whole sentence "3. My sister works in a hotel".
      if (new RegExp(`(?<!\\d)${number}\\s*[.):\\-–→]*\\s*(?:(?:là|chọn|dùng|is)\\s+)?(?:${escape(lead!)}\\s*)?(?:${picks.join("|")})(?![\\p{L}\\p{N}])`, "iu").test(said)) answered.add(number!);
    }
  }
  // "w, f, h": the first letters of the answers. The vowels are a rule about a/an.
  const letters = text.split("\n").some((line) => /^\P{L}*\p{L}(?:[\s,;.–-]+\p{L}){2,}\P{L}*$/u.test(line) && !/^[\saeiou,;.–-]*$/iu.test(line));
  return answered.size >= 3 || (exercises >= 3 && letters);
}

/**
 * Generates a grounded answer (or structured refusal/escalation outcome) in a SINGLE completeJson() call
 * strictly from retrieved chunks.
 */
export async function answerFromMaterials(
  ctx: Session,
  llm: LlmConfig,
  groupId: string,
  question: string,
  chunks: Chunk[],
  history: HistoryTurn[] = [],
  language?: string,
): Promise<TutorAnswerOutcome> {
  const draft = await completeJson(
    llm,
    "SMART",
    [
      { role: "system", content: withLocalePrompt(tutorPrompt) },
      {
        role: "user",
        content: JSON.stringify({
          question,
          ...(language ? { language } : {}),
          ...(history.length > 0 ? { history } : {}),
          sources: chunks.map(({ content }, i) => ({ id: `S${i + 1}`, content })),
        }),
      },
    ],
    sourceAnswer,
  );

  const outcome = draft.outcome ?? "answer";
  const reason = draft.reason ?? "";
  if (outcome === "escalate") return { kind: outcome, reason, search: draft.search };
  if (outcome !== "answer") return { kind: outcome, reason };

  // Short labels: a model copying a UUID gets a digit wrong now and then, and the whole answer is lost.
  const byLabel = new Map(chunks.map(({ id }, i) => [`S${i + 1}`, id]));
  const parts = (draft.parts ?? []).filter((part) => part.source_ids.length > 0).map((part) => ({ ...part, source_ids: part.source_ids.map((id) => byLabel.get(id.replace(/^\[|\]$/g, "").toUpperCase()) ?? id) }));
  if (parts.length === 0) {
    return { kind: "escalate", reason: reason || "empty_parts", search: draft.search };
  }

  if (givesPracticeKey(parts.map((part) => part.text).join("\n"), chunks)) return { kind: "do_my_work", reason: "practice_key" };

  // 422: a made-up source. The teacher answers instead of the student getting an error.
  const verified = await verifyGroundedAnswer(ctx, groupId, { outcome: "answer", parts }, chunks)
    .catch((error) => { if (error instanceof HttpError && error.status === 422) return null; throw error; });
  if (!verified) return { kind: "escalate", reason: "unverified_citations" };
  return { kind: "answer", answer: verified.answer, citations: verified.citations };
}
