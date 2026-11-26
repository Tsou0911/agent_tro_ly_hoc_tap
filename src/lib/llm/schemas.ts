import { z } from "zod";

/** Tutor answer: every part must cite 1-5 retrieved chunk ids. */
export const sourceAnswer = z.object({
  parts: z.array(z.object({ text: z.string().trim().min(1).max(1400), source_ids: z.array(z.string().uuid()).min(1).max(5) })).min(1).max(4),
});
export type SourceAnswer = z.infer<typeof sourceAnswer>;

/** Minimal shape of an OpenAI-compatible /chat/completions response. */
export const chatCompletionResponse = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable().optional() }) })).default([]),
});
