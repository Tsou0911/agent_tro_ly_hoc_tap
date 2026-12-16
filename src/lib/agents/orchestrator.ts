import { checkDb, type Session } from "../api";
import { answerFromMaterials } from "../agent/answer";
import { classifyQuestion } from "../agent/classify";
import { escalateToTeacher } from "../agent/escalate";
import {
  guidePracticeRequest,
  refuseDoMyWork,
  refuseOutOfScope,
  requestsFinishedWork,
} from "../agent/guardrails";
import { complete, type LlmConfig } from "../llm/client";
import { retrieve } from "../rag/retriever";
import type { Citation } from "../verifier/deterministic";
import { transcriptionPrompt } from "./prompts";

export type Question = {
  group_id: string;
  question: string;
  image?: string;
  ocr_text?: string;
};

export type TutorResponseType = "answer" | "escalated" | "refused" | "offtopic";

export type TutorResponse = {
  type: TutorResponseType;
  answer: string;
  citations: Citation[];
  escalation_id?: string;
};

export async function tutor(ctx: Session, input: Question, llm: LlmConfig): Promise<TutorResponse> {
  if (requestsFinishedWork(input.question)) {
    return { type: "refused", answer: refuseDoMyWork(input.question), citations: [] };
  }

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

  const classification = await classifyQuestion(llm, combinedQuestion, hasMaterials);

  if (classification.intent === "do_my_work") {
    return { type: "refused", answer: refuseDoMyWork(combinedQuestion), citations: [] };
  }

  if (classification.intent === "out_of_scope") {
    return { type: "offtopic", answer: refuseOutOfScope(), citations: [] };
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
      ai_context: `Tự động chuyển tiếp (${classification.intent}): Không tìm thấy đoạn tài liệu khớp từ khóa. Lý do: ${classification.reason}`,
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
      ai_context: `Tự động chuyển tiếp (${classification.intent}): Đã tra cứu ${chunks.length} đoạn tài liệu nhưng nội dung chưa đủ để trả lời. Lý do: ${classification.reason}`,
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
