import type { ExerciseGradeStatus, ExerciseQuestionType, KnowledgeItemKind, LevelSystem } from "@/types/database";
import type { MemoryStage } from "@/lib/exercise/memory";
import type { Track } from "@/lib/exercise/practice";
import { vi } from "@/lib/i18n/vi";
import type { SelfLearnLanguageCode } from "@/lib/languages";

export interface KnowledgeExample {
  target: string;
  pinyin?: string;
  reading?: string;
  vi: string;
}

/** One grammar lesson or one word, with this student's memory of it. */
export interface PracticeItem {
  id: string;
  language: SelfLearnLanguageCode;
  level_system: LevelSystem;
  display_level: string;
  kind: KnowledgeItemKind;
  collection: string;
  topic: string;
  title_vi: string;
  title_target: string;
  summary_vi: string;
  body_vi: string;
  examples: KnowledgeExample[];
  search_keywords: string;
  questions: number;
  stage: MemoryStage;
  due: boolean;
  due_at: string | null;
}

export interface PracticeData {
  items: PracticeItem[];
  /** Questions of a level that ask no listed word. */
  unlinked: Record<string, number>;
  /** Questions whose newest answer is wrong. */
  mistakes: number;
}

/** What an exercise is drawn from: `query` goes to GET /api/self-learn/exercises. */
export interface ExerciseView {
  key: string;
  title: string;
  level: string;
  query: Record<string, string> & { language: SelfLearnLanguageCode; track: Track };
}

export interface QuestionView {
  id: string;
  knowledge_item_id: string | null;
  language: SelfLearnLanguageCode;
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
  return accepted.join(type !== "sentence_ordering" ? " / " : language === "zh-CN" || language === "ja-JP" ? "" : " ");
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
  question: {
    id: string;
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
