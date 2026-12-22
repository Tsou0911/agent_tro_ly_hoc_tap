import type { Session } from "../../api";
import { vi } from "../../i18n/vi";
import { answerFromMaterials } from "./answer";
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
import type { HistoryTurn } from "./history";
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

/** Hard ceiling on provider LLM calls per tutor turn (Phase B cost-cut: no separate classifier call). */
export const MAX_TUTOR_LLM_CALLS_PER_TURN = 2;

/** `history` comes from server-written tutor_messages (C-24); it helps read the question and is never a citation source. */
export async function tutor(ctx: Session, input: Question, llm: LlmConfig, history: HistoryTurn[] = []): Promise<TutorResponse> {
  const screened = screenQuestion(input.question);
  if (screened) return { ...screened, citations: [] };

  const budgetedLlm: LlmConfig = {
    ...llm,
    budget: llm.budget ?? { maxCalls: MAX_TUTOR_LLM_CALLS_PER_TURN, used: 0 },
  };

  let imageText = input.ocr_text ?? "";
  if (input.image) {
    const transcribed = await complete(budgetedLlm, "VISION", [
      { role: "system", content: transcriptionPrompt },
      { role: "user", content: [{ type: "image_url", image_url: { url: input.image } }] },
    ]);
    imageText = [imageText, transcribed].filter(Boolean).join("\n");
  }

  const combinedQuestion = [input.question, imageText.slice(0, 5000)].filter(Boolean).join("\n");
  if (requestsFinishedWork(combinedQuestion)) {
    return { type: "refused", answer: refuseDoMyWork(combinedQuestion), citations: [] };
  }

  // TUTOR_MODE=agent swaps the search → answer → escalate steps for the budgeted agent loop (C-23);
  // its budget is capped by remaining calls in MAX_TUTOR_LLM_CALLS_PER_TURN.
  if (process.env.TUTOR_MODE === "agent") {
    const remainingCalls = Math.max(1, budgetedLlm.budget!.maxCalls - budgetedLlm.budget!.used);
    return runTutorAgent(
      ctx,
      budgetedLlm,
      { group_id: input.group_id, question: combinedQuestion, intent: { intent: "in_materials", reason: "direct" }, history },
      { maxLlmCalls: remainingCalls },
    );
  }

  const chunks = await retrieve(ctx, input.group_id, combinedQuestion);
  if (chunks.length === 0) {
    const esc = await escalateToTeacher(ctx, {
      group_id: input.group_id,
      question: combinedQuestion,
      ai_context: vi.ai.autoEscalatedNoChunks("in_scope_no_source", "no_matching_chunks"),
    });
    return {
      type: "escalated",
      answer: esc.message,
      escalation_id: esc.escalationId,
      citations: [],
    };
  }

  const outcome = await answerFromMaterials(ctx, budgetedLlm, input.group_id, combinedQuestion, chunks, history);
  if (outcome.kind === "do_my_work") {
    return { type: "refused", answer: refuseDoMyWork(combinedQuestion), citations: [] };
  }
  if (outcome.kind === "out_of_scope") {
    return { type: "offtopic", answer: refuseOutOfScope(), citations: [], off_topic: true };
  }
  if (outcome.kind === "practice_request") {
    return { type: "offtopic", answer: guidePracticeRequest(), citations: [] };
  }
  if (outcome.kind === "escalate") {
    const esc = await escalateToTeacher(ctx, {
      group_id: input.group_id,
      question: combinedQuestion,
      ai_context: vi.ai.autoEscalatedWeak("in_materials", chunks.length, outcome.reason),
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
    answer: outcome.answer,
    citations: outcome.citations,
  };
}
