import { checkDb, HttpError, type Session } from "../../api";
import { vi } from "../../i18n/vi";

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
    throw new HttpError(500, vi.ai.escalateFailed);
  }

  return {
    escalationId: result.data.id,
    message: vi.ai.escalated,
  };
}
