import { z } from "zod";
import { CEFR_LEVELS } from "./taxonomy";

export const selfLearnLanguageSchema = z.enum(["en-US", "zh-CN", "ja-JP", "ko-KR", "de-DE"]);
export const levelSystemSchema = z.enum(["CEFR", "HSK", "JLPT", "TOPIK"]);
export const cefrLevelSchema = z.enum(CEFR_LEVELS).nullable();
export const knowledgeKindSchema = z.enum(["theory", "grammar", "vocab", "sentence_pattern"]);
export const exerciseQuestionTypeSchema = z.enum(["mcq", "fill_in_blank", "sentence_ordering", "reading", "listening", "open_response"]);
export const normalizerProfileSchema = z.enum(["en-US", "zh-CN", "exact"]);
export const contentStatusSchema = z.enum(["draft", "pending_review", "verified", "rejected", "archived"]);

export const knowledgeExampleSchema = z.object({
  target: z.string().trim().min(1).max(400),
  pinyin: z.string().trim().max(400).optional(),
  reading: z.string().trim().max(400).optional(), // kana of a Japanese sentence
  vi: z.string().trim().min(1).max(400),
});

export const knowledgeItemSeedSchema = z.object({
  slug: z.string().trim().min(3).max(160),
  language: selfLearnLanguageSchema,
  level_system: levelSystemSchema,
  display_level: z.string().trim().min(2).max(12),
  cefr_level: cefrLevelSchema,
  kind: knowledgeKindSchema,
  collection: z.string().trim().max(60).default(""),
  topic: z.string().trim().min(1).max(120),
  title_vi: z.string().trim().min(1).max(240),
  title_target: z.string().trim().max(240).default(""),
  summary_vi: z.string().trim().min(1).max(1000),
  body_vi: z.string().trim().min(1).max(4000),
  examples: z.array(knowledgeExampleSchema).max(10).default([]),
  search_keywords: z.string().trim().max(1000).default(""),
  source_attribution: z.string().trim().min(1).max(300),
});

export const exerciseSetSeedSchema = z.object({
  slug: z.string().trim().min(3).max(160),
  language: selfLearnLanguageSchema,
  level_system: levelSystemSchema,
  display_level: z.string().trim().min(2).max(12),
  cefr_level: cefrLevelSchema,
  skill: z.enum(["reading", "listening", "writing", "speaking", "grammar", "vocab", "mixed"]),
  mode: z.enum(["practice", "mock_test"]).default("practice"),
  title_vi: z.string().trim().min(1).max(240),
  description_vi: z.string().trim().max(1000).default(""),
  estimated_minutes: z.number().int().min(1).max(180).default(5),
  source_attribution: z.string().trim().min(1).max(300),
});

export const questionSeedSchema = z.object({
  slug: z.string().trim().min(3).max(160),
  exercise_set_slug: z.string().trim().min(3).max(160),
  knowledge_item_slug: z.string().trim().min(3).max(160).nullable().optional(),
  language: selfLearnLanguageSchema,
  level_system: levelSystemSchema,
  display_level: z.string().trim().min(2).max(12),
  cefr_level: cefrLevelSchema,
  question_type: exerciseQuestionTypeSchema,
  order_index: z.number().int().min(0),
  prompt_vi: z.string().trim().min(1).max(1200),
  prompt_target: z.string().trim().max(1200).default(""),
  passage: z.string().trim().max(4000).nullable().optional(),
  audio_url: z.string().trim().max(500).nullable().optional(),
  options: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
  points: z.number().int().min(1).max(100).default(1),
  answer: z.object({
    accepted_answers: z.array(z.string().trim().min(1).max(1000)) // up to a whole model text (open_response)
      .min(1).max(30),
    normalizer_profile: normalizerProfileSchema,
    static_explanation_vi: z.string().trim().min(1).max(1500),
    distractor_notes_vi: z.record(z.string(), z.string().max(400)).default({}),
  }),
});

export const selfLearnSeedFileSchema = z.object({
  version: z.literal(1),
  language: selfLearnLanguageSchema,
  level_system: levelSystemSchema,
  generated_at: z.string().datetime(),
  knowledge_items: z.array(knowledgeItemSeedSchema).min(1),
  exercise_sets: z.array(exerciseSetSeedSchema).min(1),
  questions: z.array(questionSeedSchema).min(1),
});

export type SelfLearnSeedFile = z.infer<typeof selfLearnSeedFileSchema>;

export const submittedAnswerSchema = z.union([
  z.string().max(1000),
  z.array(z.string().max(200)).max(40).refine((parts) => parts.join("").length <= 1200),
]);

export const submitExerciseAttemptSchema = z.object({
  attempt_id: z.string().uuid().optional(),
  responses: z
    .array(
      z.object({
        question_id: z.string().uuid(),
        answer: submittedAnswerSchema,
      }).strict(),
    )
    .min(1)
    .max(40), // an exercise draws about 20, more only to finish a passage
}).strict();
