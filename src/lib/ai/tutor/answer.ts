import type { Session } from "../../api";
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
  | { kind: "escalate"; reason: string };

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
): Promise<TutorAnswerOutcome> {
  if (chunks.length === 0) return { kind: "escalate", reason: "no_chunks" };

  const draft = await completeJson(
    llm,
    "SMART",
    [
      { role: "system", content: withLocalePrompt(tutorPrompt) },
      {
        role: "user",
        content: JSON.stringify({
          question,
          ...(history.length > 0 ? { history } : {}),
          sources: chunks.map(({ id, content }) => ({ id, content })),
        }),
      },
    ],
    sourceAnswer,
  );

  const outcome = draft.outcome ?? "answer";
  const reason = draft.reason ?? "";
  if (outcome === "do_my_work" || outcome === "out_of_scope" || outcome === "practice_request" || outcome === "escalate") {
    return { kind: outcome, reason };
  }

  const parts = draft.parts ?? [];
  if (parts.length === 0) {
    return { kind: "escalate", reason: reason || "empty_parts" };
  }

  const verified = await verifyGroundedAnswer(ctx, groupId, { outcome: "answer", parts }, chunks);
  if (!verified) {
    return { kind: "escalate", reason: "unverified_citations" };
  }
  return { kind: "answer", answer: verified.answer, citations: verified.citations };
}
