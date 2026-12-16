export type QuestionKind = "mcq" | "short_answer" | "essay"

/** A question as students receive it: never carries correct_answer or rubric. */
export interface StudentQuestion { id: string; order_index: number; question_type: QuestionKind; prompt: string; options: unknown; points: number }
