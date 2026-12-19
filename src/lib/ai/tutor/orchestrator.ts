import { checkDb, type Session } from "../../api";
import { vi } from "../../i18n/vi";
import { answerFromMaterials } from "./answer";
import { classifyQuestion } from "./classify";
import { escalateToTeacher } from "./escalate";
import {
  guidePracticeRequest,
  refuseDoMyWork,
  refuseOutOfScope,
  requestsFinishedWork,
  screenQuestion,
} from "../guardrails";
import { complete, type LlmConfig } from "../../llm/client";
import { retrieve } from "../../rag/retriever";
import type { Citation } from "./verify";
import { runTutorAgent, type AgentTrace } from "./loop";
import type { Card } from "./tools";
import { withHistory, type HistoryTurn } from "./history";
import { transcriptionPrompt } from "../prompts";

export type Question = {
  group_id: string;
  question: string;
  image?: string;
  ocr_text?: string;
};

export type TutorResponseType = "answer" | "escalated" | "refused" | "offtopic" | "no_ai";

export type TutorResponse = {
  type: TutorResponseType;
  answer: string;
  citations: Citation[];
  escalation_id?: string;
  trace?: AgentTrace;
  cards?: Card[];
  /** The question has nothing to do with the class (a strike). An offer to open Practice is "offtopic" without it. */
  off_topic?: boolean;
};

/** `history` comes from server-written tutor_messages (C-24); it helps read the question and is never a citation source. */
export async function tutor(ctx: Session, input: Question, llm: LlmConfig, history: HistoryTurn[] = []): Promise<TutorResponse> {
  const screened = screenQuestion(input.question);
  if (screened) return { ...screened, citations: [] };

  let imageText = input.ocr_text ?? "";
  if (input.image) {
    const transcribed = await complete(llm, "VISION", [
      { role: "system", content: transcriptionPrompt },
      { role: "user", content: [{ type: "image_url", image_url: { url: input.image } }] },
    ]);
    imageText = [imageText, transcribed].filter(Boolean).join("\n");
  }

  const combinedQuestion = [input.question, imageText.slice(0, 5000)].filter(Boolean).join("\n");
  if (requestsFinishedWork(combinedQuestion)) {
    return { type: "refused", answer: refuseDoMyWork(combinedQuestion), citations: [] };
  }

  const materialsCheck = await ctx.db
    .from("materials")
    .select("id")
    .eq("group_id", input.group_id)
    .limit(1);
  checkDb(materialsCheck.error);
  const hasMaterials = (materialsCheck.data?.length ?? 0) > 0;

  const classification = await classifyQuestion(llm, withHistory(combinedQuestion, history), hasMaterials);

  if (classification.intent === "do_my_work") {
    return { type: "refused", answer: refuseDoMyWork(combinedQuestion), citations: [] };
  }

  if (classification.intent === "out_of_scope") {
    return { type: "offtopic", answer: refuseOutOfScope(), citations: [], off_topic: true };
  }

  // TUTOR_MODE=agent swaps the search → answer → escalate steps for the budgeted agent loop (C-23); its
  // read-only student tools (C-25) also serve practice requests and questions about the student's own progress.
  if (process.env.TUTOR_MODE === "agent") {
    return runTutorAgent(ctx, llm, { group_id: input.group_id, question: combinedQuestion, intent: classification, history });
  }

  if (classification.intent === "practice_request") {
    const chunks = await retrieve(ctx, input.group_id, combinedQuestion);
    if (chunks.length > 0) {
      const grounded = await answerFromMaterials(ctx, llm, input.group_id, combinedQuestion, chunks);
      if (grounded) {
        return { type: "answer", answer: grounded.answer, citations: grounded.citations };
      }
    }
    return { type: "offtopic", answer: guidePracticeRequest(), citations: [] };
  }

  const chunks = await retrieve(ctx, input.group_id, combinedQuestion);
  if (chunks.length === 0) {
    const esc = await escalateToTeacher(ctx, {
      group_id: input.group_id,
      question: combinedQuestion,
      ai_context: vi.ai.autoEscalatedNoChunks(classification.intent, classification.reason),
    });
    return {
      type: "escalated",
      answer: esc.message,
      escalation_id: esc.escalationId,
      citations: [],
    };
  }

  const grounded = await answerFromMaterials(ctx, llm, input.group_id, combinedQuestion, chunks);
  if (!grounded) {
    const esc = await escalateToTeacher(ctx, {
      group_id: input.group_id,
      question: combinedQuestion,
      ai_context: vi.ai.autoEscalatedWeak(classification.intent, chunks.length, classification.reason),
    });
    return {
      type: "escalated",
      answer: esc.message,
      escalation_id: esc.escalationId,
      citations: [],
    };
  }

  return {
    type: "answer",
    answer: grounded.answer,
    citations: grounded.citations,
  };
}
