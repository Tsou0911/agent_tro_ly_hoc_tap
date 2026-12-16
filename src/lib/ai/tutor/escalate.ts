import { checkDb, HttpError, type Session } from "../../api";

export type EscalationInput = {
  group_id: string;
  question: string;
  ai_context: string;
};

export type EscalationOutcome = {
  escalationId: string;
  message: string;
};

/** Inserts an open escalation for the teacher when no grounded material passage answers the student's question. */
export async function escalateToTeacher(ctx: Session, input: EscalationInput): Promise<EscalationOutcome> {
  const question = input.question.trim().slice(0, 4000);
  const aiContext = input.ai_context.slice(0, 8000);

  const result = await ctx.db
    .from("escalations")
    .insert({
      group_id: input.group_id,
      student_id: ctx.user.id,
      question,
      ai_context: aiContext,
    })
    .select("id")
    .single();

  checkDb(result.error);
  if (!result.data?.id) {
    throw new HttpError(500, "Không thể chuyển câu hỏi tới giáo viên.");
  }

  return {
    escalationId: result.data.id,
    message:
      "Mình chưa tìm thấy đoạn tài liệu nào trong lớp đủ phù hợp để trả lời chính xác câu hỏi này. Câu hỏi đã được tự động chuyển tới giáo viên để hỗ trợ bạn.",
  };
}
