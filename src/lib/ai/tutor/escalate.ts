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

/**
 * The student's same question that still waits for the teacher: sent again (after a reload, say) it is not a new one.
 * Compared here, not in the query: a long question would not fit in the URL.
 */
export async function waitingQuestion(ctx: Session, groupId: string, question: string): Promise<string | undefined> {
  const recent = await ctx.db.from("escalations").select("id,question")
    .eq("group_id", groupId).eq("student_id", ctx.user.id).eq("status", "open").order("created_at", { ascending: false }).limit(50);
  checkDb(recent.error);
  return recent.data?.find((row) => row.question.trim() === question)?.id;
}

/** Inserts an open escalation for the teacher when no grounded material passage answers the student's question. */
export async function escalateToTeacher(ctx: Session, input: EscalationInput): Promise<EscalationOutcome> {
  const question = input.question.trim().slice(0, 4000);
  const aiContext = input.ai_context.slice(0, 8000);
  const waiting = await waitingQuestion(ctx, input.group_id, question);
  if (waiting) return { escalationId: waiting, message: vi.ai.escalated };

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
