import type { ExerciseGradeStatus, ExerciseQuestionType, KnowledgeItemKind, LevelSystem } from "@/types/database";
import { vi } from "@/lib/i18n/vi";
import type { SelfLearnLanguageCode } from "@/lib/languages";

export interface KnowledgeExample {
  target: string;
  pinyin?: string;
  vi: string;
}

export interface KnowledgeItemView {
  id: string;
  slug: string;
  language: SelfLearnLanguageCode;
  level_system: LevelSystem;
  display_level: string;
  cefr_level: string | null;
  kind: KnowledgeItemKind;
  topic: string;
  title_vi: string;
  title_target: string;
  summary_vi: string;
  body_vi: string;
  examples: KnowledgeExample[];
  search_keywords: string;
  source_attribution: string;
}

export interface ExerciseSetView {
  id: string;
  slug: string;
  language: SelfLearnLanguageCode;
  level_system: LevelSystem;
  display_level: string;
  cefr_level: string | null;
  skill: string;
  mode: "practice" | "mock_test";
  title_vi: string;
  description_vi: string;
  estimated_minutes: number;
  source_attribution: string;
}

export interface QuestionView {
  id: string;
  slug: string;
  exercise_set_id: string;
  knowledge_item_id: string | null;
  language: SelfLearnLanguageCode;
  level_system: LevelSystem;
  display_level: string;
  question_type: ExerciseQuestionType;
  order_index: number;
  prompt_vi: string;
  prompt_target: string;
  passage: string | null;
  audio_url: string | null;
  options: string[];
  points: number;
  version: number;
}

/** An open task is done or too short, never right or wrong (S2-13). */
export const gradeLabel = (type: ExerciseQuestionType, status: ExerciseGradeStatus) =>
  (type === "open_response" ? vi.selfLearn.openLabels : vi.selfLearn.gradeLabels)[status];

export interface GradedQuestionResultView {
  question_id: string;
  question_version: number;
  submitted_answer: string | string[];
  grade_status: ExerciseGradeStatus;
  score_ratio: number;
  accepted_answers: string[];
  static_explanation_vi: string;
  distractor_note_vi: string | null;
}

export interface SubmitAttemptResponse {
  attempt_id: string;
  score: number;
  correct_count: number;
  total_count: number;
  results: GradedQuestionResultView[];
}

/** The key as text: one ordered sentence for ordering tasks, alternatives for the rest. */
export function acceptedText(type: ExerciseQuestionType, language: SelfLearnLanguageCode, accepted: string[]) {
  return accepted.join(type !== "sentence_ordering" ? " / " : language === "zh-CN" ? "" : " ");
}

export interface MistakeItemView {
  id: string;
  attempt_id: string;
  question_id: string;
  submitted_answer: string | string[];
  grade_status: ExerciseGradeStatus;
  score_ratio: number;
  graded_snapshot: {
    accepted_answers?: string[];
    static_explanation_vi?: string;
    distractor_note_vi?: string | null;
  };
  created_at: string;
  exercise_set_title: string;
  question: {
    id: string;
    exercise_set_id: string;
    knowledge_item_id: string | null;
    language: SelfLearnLanguageCode;
    display_level: string;
    question_type: ExerciseQuestionType;
    prompt_vi: string;
    prompt_target: string;
    passage: string | null;
  };
}

export interface SelfLearnAskResponse {
  type: "answer" | "no_ai" | "refused" | "offtopic";
  answer: string;
  sources: Array<{ id: string; slug: string; title_vi: string; display_level: string }>;
}
