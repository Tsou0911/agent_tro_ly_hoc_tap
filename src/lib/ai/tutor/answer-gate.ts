import "server-only";
import { createAdminClient } from "../../supabase/admin";

/** Answers, text by text, whether it gives an accepted answer away. */
export type AnswerGate = (texts: string[]) => Promise<boolean[]>;

/**
 * Gate for one wrong question without options (or all of an attempt's, without questionId). The database compares and says only
 * yes or no: the key is never read here. When it cannot answer, everything counts as revealing.
 */
export const answerGate = (studentId: string, attemptId: string, questionId?: string): AnswerGate => async (texts) => {
  if (!texts.length) return [];
  const result = await createAdminClient().rpc("reveals_answer", {
    p_student_id: studentId, p_attempt_id: attemptId, p_question_id: questionId ?? null, p_texts: texts,
  });
  if (result.error) console.warn(`answer gate failed: ${result.error.code}`);
  return result.error || result.data?.length !== texts.length ? texts.map(() => true) : result.data;
};
