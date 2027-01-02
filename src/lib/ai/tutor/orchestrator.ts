import { checkDb, HttpError, type Session } from "../../api";
import { vi } from "../../i18n/vi";
import { answerFromMaterials } from "./answer";
import { escalateToTeacher } from "./escalate";
import {
  guidePracticeRequest,
  refuseDoMyWork,
  refuseOutOfScope,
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
  /** Language the class learns: a second search uses it for its keywords. */
  language?: string;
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

/** Whether the student can see any material at all (RLS); without one an LLM call has nothing to work with. */
async function hasMaterials(ctx: Session, groupId: string): Promise<boolean> {
  const { data, error } = await ctx.db.from("materials").select("id").eq("group_id", groupId).limit(1);
  checkDb(error);
  return Boolean(data?.length);
}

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

  // "Còn câu phủ định của nó?" finds nothing by itself: the question before it says about what.
  const previous = history.findLast((turn) => turn.role === "user")?.content ?? "";
  let chunks = await retrieve(ctx, input.group_id, [combinedQuestion, previous].filter(Boolean).join("\n"));
  if (chunks.length === 0 && !(await hasMaterials(ctx, input.group_id))) {
    const esc = await escalateToTeacher(ctx, {
      group_id: input.group_id,
      question: combinedQuestion,
      ai_context: vi.ai.autoEscalatedNoChunks,
    });
    return {
      type: "escalated",
      answer: esc.message,
      escalation_id: esc.escalationId,
      citations: [],
    };
  }

  const answer = () => answerFromMaterials(ctx, budgetedLlm, input.group_id, combinedQuestion, chunks, history, input.language);
  let outcome = await answer();
  // A Vietnamese question shares few words with a foreign-language material: search once more with the model's keywords, within the budget.
  if (outcome.kind === "escalate" && outcome.search && budgetedLlm.budget!.used < budgetedLlm.budget!.maxCalls) {
    const found = await retrieve(ctx, input.group_id, outcome.search, { seen: chunks.map((chunk) => chunk.id) });
    if (found.length > 0) {
      chunks = [...found, ...chunks];
      const first = outcome;
      // 502 = an unreadable second reply: the first one still hands the question to the teacher.
      outcome = await answer().catch((error) => { if (error instanceof HttpError && error.status === 502) return first; throw error; });
    }
  }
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
      ai_context: vi.ai.autoEscalatedWeak(chunks.length, /^[a-z_]*$/.test(outcome.reason) ? "" : outcome.reason), // "empty_parts" and the like mean nothing to a teacher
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
