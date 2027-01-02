import type { AimCadence, JoinMode, PracticeSetStatus } from "@/types/database";
export const GROUP_TAB_KEYS = ["members", "aims", "materials", "tests", "questions", "hints", "progress", "report"] as const;

export type GroupTabKey = (typeof GROUP_TAB_KEYS)[number];

export interface GroupMemberItem {
  id: string;
  name: string;
  nickname: string | null;
  joined_at: string;
  status: "active" | "pending";
}

export interface GroupSettingsItem {
  join_mode: JoinMode;
  invite_expires_at: string | null;
  locked: boolean;
}

export interface GroupAimItem {
  id: string;
  cadence: AimCadence;
  title: string;
  description: string;
  start_date: string;
  end_date: string;
  target_tests: number;
  target_min_score: number;
  target_listening: number;
  target_writing: number;
  target_speaking_mins: number;
}

export interface PracticeSetSummary {
  questionsCount: number;
  questionsStatus: PracticeSetStatus | null;
  keywordsCount: number;
  keywordsStatus: PracticeSetStatus | null;
}

export interface GroupMaterialItem {
  id: string;
  title: string;
  file_type: string;
  created_at: string;
  signedUrl: string | null;
  chunkCount: number;
  release_at: string | null;
  prerequisite_id: string | null;
  practiceSets?: PracticeSetSummary;
}

export interface GroupHintItem {
  id: string;
  body: string;
  material_id: string | null;
  question_id: string | null;
}

/** A test question a hint can be attached to; the label is already shortened on the server. */
export interface GroupQuestionItem {
  id: string;
  label: string;
}

export interface GroupTestItem {
  id: string;
  title: string;
  description: string;
  due_date: string | null;
  time_limit_mins: number | null;
  is_published: boolean;
  questionCount: number;
  submissionCount: number;
}

export interface GroupEscalationItem {
  id: string;
  studentName: string;
  question: string;
  ai_context: string;
  teacher_reply: string | null;
  status: "open" | "answered";
  created_at: string;
  answered_at: string | null;
}
