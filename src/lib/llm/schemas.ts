import { z } from "zod";

/** Keywords for one more search of the class materials. A bad value is dropped: it must not cost the whole reply. */
const searchAgain = z.string().trim().max(200).optional().catch(undefined);

/** Tutor answer: single-call discriminated outcome (answer/escalate/refuse/offtopic/practice) with verified citations. */
export const sourceAnswer = z.object({
  outcome: z.enum(["answer", "escalate", "do_my_work", "out_of_scope", "practice_request"]).default("answer"),
  reason: z.string().trim().max(300).optional().catch(undefined),
  search: searchAgain,
  // The prompts ask for fewer points; a complete answer with a few more is still a good answer.
  parts: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(1400),
        // Checked against this turn's passages by the caller, not by format. A point without a source is dropped there, not the whole reply.
        source_ids: z.array(z.string().trim().min(1)).max(5),
      }),
    )
    .max(8)
    .default([]), // a refusal or an escalation may leave it out
});
export type SourceAnswer = z.infer<typeof sourceAnswer>;

/** Agent answers may also cite the student's own data that a tool returned this turn (C-25). */
export const DATA_SOURCE_ID = /^data:(?:progress|attempt:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const agentParts = z
  .array(
    z.object({
      text: z.string().trim().min(1).max(1400),
      source_ids: z.array(z.union([z.string().uuid(), z.string().regex(DATA_SOURCE_ID)])).min(1).max(5),
    }),
  )
  .max(4);

/** One tutor-agent planner step (C-23, C-25): a tool call, an answer with cited ids, or a hand-over to the teacher. */
export const agentStep = z.discriminatedUnion("action", [
  z.object({ action: z.literal("search"), query: z.string().trim().min(2).max(200) }),
  z.object({ action: z.literal("get_my_progress") }),
  z.object({ action: z.literal("get_test_review"), attempt_id: z.string().uuid() }),
  z.object({
    action: z.literal("suggest_practice"),
    mode: z.enum(["listening", "speaking", "writing"]),
    topic: z.string().trim().min(2).max(120),
  }),
  z.object({ action: z.literal("answer"), parts: agentParts }),
  z.object({ action: z.literal("escalate"), reason: z.string().trim().min(1).max(300) }),
]);
export type AgentStep = z.infer<typeof agentStep>;

/** Teacher assistant (C-27): open questions grouped by topic. refs are 1-based positions in the input list, not UUIDs, so 50 questions fit the output budget. */
export const questionGroups = z.object({
  groups: z
    .array(z.object({ label: z.string().trim().min(1).max(120), refs: z.array(z.number().int()).min(1).max(50) }))
    .max(50),
});
export type QuestionGroupsOutput = z.infer<typeof questionGroups>;

/** One reflector chat step (P1-02): a reply, and on done the three weekly_reflections fields. */
const reflectionField = z.string().trim().max(1000).optional();
export const reflectorStep = z.object({
  reply: z.string().trim().min(1).max(1500),
  done: z.boolean(),
  strengths: reflectionField,
  weaknesses: reflectionField,
  next_week_action: reflectionField,
}).refine((step) => !step.done || Boolean(step.next_week_action), { path: ["next_week_action"] });
export type ReflectorStep = z.infer<typeof reflectorStep>;

/** One Mewmew reply (M9-02a): up to three cited points and one guiding question. source_ids are the S1…Sn labels of this turn. */
export const mewmewReply = z.object({
  off_topic: z.boolean().default(false),
  parts: z.array(z.object({ text: z.string().trim().min(1).max(600), source_ids: z.array(z.string()).max(3) })).max(3),
  question: z.string().trim().max(300),
  search: searchAgain,
});
export type MewmewReply = z.infer<typeof mewmewReply>;

/** Intent classification for student questions in the AI tutor pipeline. */
export const intentSchema = z.object({
  intent: z.enum([
    "in_materials",
    "in_scope_no_source",
    "out_of_scope",
    "do_my_work",
    "practice_request",
  ]),
  reason: z.string().max(500),
});
export type TutorIntent = z.infer<typeof intentSchema>;

/** Minimal shape of an OpenAI-compatible /chat/completions response. */
export const chatCompletionResponse = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable().optional() }) })).default([]),
  usage: z
    .object({
      prompt_tokens: z.number().nonnegative().optional(),
      completion_tokens: z.number().nonnegative().optional(),
    })
    .nullish(),
});

/** Lenient shape of a provider error body (OpenAI-style), used to spot insufficient_quota on 429. */
export const providerErrorBody = z.object({
  error: z
    .object({
      code: z.union([z.string(), z.number()]).nullish(),
      type: z.string().nullish(),
    })
    .nullish(),
});

/** Minimal shape of an OpenAI-compatible /embeddings response. */
/** OpenAI-compatible POST /audio/transcriptions with response_format=verbose_json (M6-04). Seconds. */
export const transcriptionResponse = z.object({
  duration: z.number().nonnegative().optional(),
  segments: z.array(z.object({ start: z.number().nonnegative(), end: z.number().nonnegative(), text: z.string() })),
});

export const embeddingResponse = z.object({
  data: z.array(z.object({ index: z.number().int().nonnegative(), embedding: z.array(z.number()) })),
});
