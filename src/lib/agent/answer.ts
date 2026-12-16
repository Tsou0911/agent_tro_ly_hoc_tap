import type { Session } from "../api";
import { tutorPrompt } from "../agents/prompts";
import { completeJson, type LlmConfig } from "../llm/client";
import { sourceAnswer } from "../llm/schemas";
import type { Chunk } from "../rag/retriever";
import { verifyGroundedAnswer, type Citation } from "../verifier/deterministic";

export type GroundedTutorAnswer = {
  answer: string;
  citations: Citation[];
};

/** Generates a grounded answer strictly from retrieved chunks; returns null if chunks are insufficient. */
export async function answerFromMaterials(
  ctx: Session,
  llm: LlmConfig,
  groupId: string,
  question: string,
  chunks: Chunk[],
): Promise<GroundedTutorAnswer | null> {
  if (chunks.length === 0) return null;

  const draft = await completeJson(
    llm,
    "SMART",
    [
      { role: "system", content: tutorPrompt },
      {
        role: "user",
        content: JSON.stringify({
          question,
          sources: chunks.map(({ id, content }) => ({ id, content })),
        }),
      },
    ],
    sourceAnswer,
  );

  if (draft.parts.length === 0) {
    return null;
  }

  return verifyGroundedAnswer(ctx, groupId, draft, chunks);
}
