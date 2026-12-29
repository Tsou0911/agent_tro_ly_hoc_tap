/** Phản ánh schema.sql. UUID, ngày và timestamptz đi qua PostgREST dưới dạng chuỗi. */
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json | undefined }
export type Role = 'teacher' | 'student'
export type QuestionType = 'mcq' | 'short_answer' | 'gap_fill' | 'reading' | 'listening' | 'speaking' | 'essay'
export type ExamSessionStatus = 'active' | 'locked' | 'submitted' | 'expired'
export type PracticeMode = 'listening' | 'speaking' | 'writing' | 'image' | 'reading'
export type AimCadence = 'once' | 'daily' | 'weekly'
export type LlmKeyStatus = 'unverified' | 'ok' | 'invalid' | 'quota_exhausted'
export type LlmUsageSource = 'teacher' | 'trial'
export type MaterialKind = 'document' | 'audio' | 'video' | 'transcript'
export type JoinMode = 'auto' | 'approval'
export type MembershipStatus = 'pending' | 'active' | 'removed'
export type PracticeSetKind = 'questions' | 'keywords'
export type PracticeSetStatus = 'draft' | 'published'
export type LearningDomain = 'self_learning' | 'classroom'
export type ContentLifecycleStatus = 'draft' | 'pending_review' | 'verified' | 'rejected' | 'archived'
export type LevelSystem = 'CEFR' | 'HSK' | 'JLPT' | 'TOPIK'
export type KnowledgeItemKind = 'theory' | 'grammar' | 'vocab' | 'sentence_pattern'
export type ExerciseQuestionType = 'mcq' | 'fill_in_blank' | 'sentence_ordering' | 'reading' | 'listening' | 'open_response'
export type ExerciseGradeStatus = 'correct' | 'incorrect' | 'partially_correct'
type EventType = 'test_completed' | 'listening_done' | 'speaking_done' | 'writing_done' | 'doc_question' | 'reflection_done' | 'mewmew_question' | 'reading_done'
type Entity = { id: string }
type Created = Entity & { created_at: string }
type InGroup = { group_id: string }
type Learner = InGroup & { student_id: string }
type ForeignKey<Name extends string, Column extends string, Ref extends string> = {
  foreignKeyName: Name
  columns: [Column]
  isOneToOne: false
  referencedRelation: Ref
  referencedColumns: ['id']
}
type GroupFK<T extends string> = ForeignKey<`${T}_group_id_fkey`, 'group_id', 'groups'>
type PersonFK<T extends string, C extends string> = ForeignKey<`${T}_${C}_fkey`, C, 'profiles'>
type Table<R, Required extends keyof R, Relationships extends unknown[] = []> = {
  Row: R
  Insert: Pick<R, Required> & Partial<Omit<R, Required>>
  Update: Partial<R>
  Relationships: Relationships
}

type Profile = Created & { full_name: string | null; nickname: string | null; role: Role }
type Group = Created & {
  teacher_id: string; name: string; language: string; join_code: string
  join_mode: JoinMode; invite_expires_at: string | null; locked: boolean
}
type Aim = Created & InGroup & {
  title: string; description: string; start_date: string; end_date: string
  target_tests: number; target_min_score: number; target_listening: number; target_writing: number; target_speaking_mins: number
  cadence: AimCadence
}
type Material = Created & InGroup & {
  uploader_id: string; title: string; file_url: string; file_type: string
  kind: MaterialKind; release_at: string | null; prerequisite_id: string | null; duration_seconds: number | null
}
type Chunk = Entity & InGroup & {
  material_id: string; chunk_index: number; content: string; fts: string; embedding: string | null; embedding_model: string | null
  page: number | null; start_ms: number | null; end_ms: number | null
}
type MaterialCompletion = InGroup & { material_id: string; student_id: string; completed_at: string }
type Test = Created & InGroup & {
  creator_id: string; title: string; description: string; due_date: string | null; time_limit_mins: number | null; is_published: boolean
  shuffle_questions: boolean; shuffle_options: boolean; lockdown: 'off' | 'web' | 'strict'
  violation_policy: 'log' | 'warn' | 'lock' | 'submit'; max_violations: number
}
type TestSection = Entity & {
  test_id: string; order_index: number; title: string; time_limit_mins: number | null
  passage: string | null; audio_path: string | null; max_plays: number | null
}
export type Question = Entity & {
  test_id: string; order_index: number; question_type: QuestionType; prompt: string; options: Json; correct_answer: string | null
  rubric: string | null; points: number; section_id: string | null
}
/** order_seed stays below 2^53, so it is exact as a JSON number. */
type ExamSession = Entity & {
  test_id: string; student_id: string; status: ExamSessionStatus; client_kind: 'web' | 'seb' | 'native'; order_seed: number
  started_at: string; deadline: string | null; ip: string | null; user_agent: string | null; device_hash: string | null
  last_seq: number; last_heartbeat_at: string | null; violations: number
  /** M7-04: autosaved answers, question id → answer (same shape as test_attempts.answers). */
  draft_answers: Json
  /** Autosaves so far; save_exam_answers limits them. */
  draft_saves: number
  /** M7-05: question id → object path in the exam-recordings bucket (save_exam_recording). */
  recordings: Json
  /** Audit fix: recordings uploaded in this session (each costs one STT call; capped in save_exam_recording). */
  recording_uploads: number
  /** M8-10: last time the teacher reopened the session after a violation lock (resume_exam). */
  unlocked_at: string | null; unlocked_by: string | null
  /** Every reopening, oldest first. */
  unlocks: string[]
}
export type IntegrityDecision = 'cleared' | 'warned' | 'invalidated'
/** M8-05 + M8-10: signals is Signal[] and insufficient is SignalCode[] of src/lib/integrity/score.ts. */
export type IntegrityReportRow = {
  session_id: string; score: number; level: 'low' | 'medium' | 'high'; signals: Json; insufficient: Json
  explanation: string | null; computed_at: string
  teacher_decision: IntegrityDecision | null; teacher_note: string | null; decided_at: string | null; decided_by: string | null
}
type ExamAudioPlay = { session_id: string; section_id: string; plays_used: number }
/** M8-04: telemetry. Client events have seq > 0; the server signals ip_change, device_change, parallel_session use seq -1..-3. */
export type ExamEventType = 'heartbeat' | 'visibility_hidden' | 'blur' | 'fullscreen_exit' | 'copy' | 'paste' | 'cut' | 'contextmenu'
  | 'devtools_key' | 'print_key' | 'text_injection' | 'ip_change' | 'device_change' | 'parallel_session'
type ExamEvent = {
  id: number; session_id: string; seq: number; type: ExamEventType; client_at: string | null; server_at: string
  ip: string | null; user_agent: string | null; meta: Json
}
/** What record_exam_events returns after applying tests.violation_policy. */
export type ExamTelemetryResult = { violations: number; max: number; action: 'none' | 'warn' | 'locked' | 'submitted' }
/** A question as exam_questions returns it: seeded order, no correct_answer or rubric. */
export type ExamQuestion = {
  id: string; section_id: string | null; display_order: number; question_type: QuestionType; prompt: string; options: Json; points: number
  section_title: string | null; section_time_limit_mins: number | null; passage: string | null; max_plays: number | null
}
type Attempt = Entity & {
  test_id: string; student_id: string; answers: Json; auto_score: number; ai_feedback: Json
  teacher_score: number | null; status: 'submitted' | 'graded'; submitted_at: string
}
type Escalation = Created & Learner & {
  question: string; ai_context: string; teacher_reply: string | null; status: 'open' | 'answered'; answered_at: string | null
}
type Practice = Created & Learner & {
  mode: PracticeMode; topic: string; input_summary: string; ai_feedback: Json; score: number | null; duration_seconds: number
}
type Event = Created & Learner & { event_type: EventType; numeric_value: number; metadata: Json }
type Mastery = Entity & Learner & {
  skill: 'listening' | 'speaking' | 'reading' | 'writing' | 'grammar_vocab'; mastery_prob: number; updated_at: string
}
export type ConsentKind = 'exam_telemetry' | 'voice_baseline' | 'writing_baseline'
type Consent = Created & { student_id: string; kind: ConsentKind; granted: boolean; policy_version: string }
type StudyPlanItem = Created & Learner & {
  week_start: string; day: string; skill: 'listening' | 'speaking' | 'reading' | 'writing'; material_id: string | null; minutes: number
}
type Reflection = Created & Learner & {
  week_start: string; plan_goals: Json; reflection_chat: Json; strengths: string; weaknesses: string; next_week_action: string
}
type TeacherLlmSettings = {
  teacher_id: string; preset: string; base_url: string; model_smart: string; model_fast: string; model_vision: string | null
  daily_cap_per_group: number; key_ciphertext: string; key_iv: string; key_tag: string; key_version: number; key_last4: string
  status: LlmKeyStatus; verified_at: string | null; updated_at: string
}
type TutorMessage = Created & Learner & {
  role: 'user' | 'assistant'; content: string; response_type: 'answer' | 'escalated' | 'refused' | 'offtopic' | 'no_ai' | null
  citations: Json
}
type MewmewMessage = Created & Learner & {
  context_key: string; role: 'user' | 'assistant'; content: string
  response_type: 'chat' | 'answer' | 'refused' | 'offtopic' | 'no_source' | null; citations: Json
}
type LessonHint = Created & InGroup & { author_id: string; material_id: string | null; question_id: string | null; body: string }
type StudentMemory = Learner & {
  explain_style: 'short' | 'steps' | 'examples'; use_weak_points: boolean; weak_points: Json; weak_points_at: string | null; updated_at: string
}
type PracticeSet = Entity & InGroup & {
  material_id: string; kind: PracticeSetKind; status: PracticeSetStatus; items: Json; answers: Json; updated_at: string
}
type LlmUsageRow = InGroup & { day: string; source: LlmUsageSource; calls: number; prompt_tokens: number; completion_tokens: number; stt_calls: number; stt_seconds: number }
type LlmSelfUsageRow = { student_id: string; day: string; calls: number; prompt_tokens: number; completion_tokens: number }
export type KnowledgeItemRow = Created & {
  slug: string; domain: LearningDomain; group_id: string | null; language: string; level_system: LevelSystem;
  display_level: string; cefr_level: string | null; kind: KnowledgeItemKind; collection: string; topic: string;
  title_vi: string; title_target: string; summary_vi: string; body_vi: string; examples: Json;
  search_keywords: string; search_text: string; status: ContentLifecycleStatus; author_id: string;
  reviewed_by: string | null; reviewed_at: string | null; source_attribution: string; version: number; updated_at: string;
}
export type ExerciseSetRow = Created & {
  slug: string; domain: LearningDomain; group_id: string | null; language: string; level_system: LevelSystem;
  display_level: string; cefr_level: string | null; skill: string; mode: 'practice' | 'mock_test';
  title_vi: string; description_vi: string; estimated_minutes: number; status: ContentLifecycleStatus;
  author_id: string; reviewed_by: string | null; reviewed_at: string | null; source_attribution: string; updated_at: string;
}
export type QuestionRow = Created & {
  slug: string; exercise_set_id: string; knowledge_item_id: string | null; domain: LearningDomain; group_id: string | null;
  language: string; level_system: LevelSystem; display_level: string; cefr_level: string | null;
  question_type: ExerciseQuestionType; order_index: number; prompt_vi: string; prompt_target: string;
  passage: string | null; audio_url: string | null; options: Json; points: number; version: number;
  status: ContentLifecycleStatus; author_id: string; reviewed_by: string | null; reviewed_at: string | null; updated_at: string;
}
export type ExerciseAttemptRow = Entity & {
  exercise_set_id: string | null; student_id: string; domain: LearningDomain; group_id: string | null;
  score: number; correct_count: number; total_count: number; started_at: string; submitted_at: string;
}
export type ExerciseResponseRow = Created & {
  attempt_id: string; question_id: string; student_id: string; domain: LearningDomain; group_id: string | null;
  question_version: number; submitted_answer: Json; grade_status: ExerciseGradeStatus; score_ratio: number; graded_snapshot: Json;
}
export type AimProgress = { tests: number; listening: number; writing: number; speaking_mins: number; percent: number }
/** Kỳ hiện tại (ngày VN, YYYY-MM-DD) và lịch sử kỳ của một aim. Với cadence 'once': periods_total = 1. */
export type AimPeriodSummary = {
  period_start: string; period_end: string; periods_done: number; periods_elapsed: number; periods_total: number; streak: number
}
type Tables = {
  translation_cache: Table<{ language: string; source_text: string; meaning_vi: string; created_at: string },'language'|'source_text'|'meaning_vi'>
  profiles: Table<Profile,'id'|'role'>
  groups: Table<Group,'teacher_id'|'name'|'language',[PersonFK<'groups','teacher_id'>]>
  memberships: Table<Learner & { joined_at: string; status: MembershipStatus }, keyof Learner,[GroupFK<'memberships'>,PersonFK<'memberships','student_id'>]>
  aims: Table<Aim,'group_id'|'title'|'start_date'|'end_date',[GroupFK<'aims'>]>
  materials: Table<Material,'group_id'|'uploader_id'|'title'|'file_url'|'file_type',[GroupFK<'materials'>,PersonFK<'materials','uploader_id'>]>
  material_chunks: Table<Chunk,'group_id'|'material_id'|'chunk_index'|'content',[GroupFK<'material_chunks'>, {
    foreignKeyName: 'material_chunks_material_id_group_id_fkey'
    columns: ['material_id','group_id']; isOneToOne: false; referencedRelation: 'materials'; referencedColumns: ['id','group_id']
  }]> & { Insert: { fts?: never }; Update: { fts?: never } }
  material_completions: Table<MaterialCompletion,'material_id'|'group_id'|'student_id',[PersonFK<'material_completions','student_id'>, {
    foreignKeyName: 'material_completions_material_fkey'
    columns: ['material_id','group_id']; isOneToOne: false; referencedRelation: 'materials'; referencedColumns: ['id','group_id']
  }]>
  tests: Table<Test,'group_id'|'creator_id'|'title',[GroupFK<'tests'>,PersonFK<'tests','creator_id'>]>
  test_sections: Table<TestSection,'test_id'|'order_index'|'title',[ForeignKey<'test_sections_test_id_fkey','test_id','tests'>]>
  test_questions: Table<Question,'test_id'|'order_index'|'question_type'|'prompt',[ForeignKey<'test_questions_test_id_fkey','test_id','tests'>]>
  exam_sessions: Table<ExamSession,'test_id'|'student_id'|'client_kind'|'order_seed'|'started_at',[ForeignKey<'exam_sessions_test_id_fkey','test_id','tests'>,PersonFK<'exam_sessions','student_id'>]>
  exam_audio_plays: Table<ExamAudioPlay,'session_id'|'section_id',[ForeignKey<'exam_audio_plays_session_id_fkey','session_id','exam_sessions'>,ForeignKey<'exam_audio_plays_section_id_fkey','section_id','test_sections'>]>
  integrity_reports: Table<IntegrityReportRow,'session_id'|'score'|'level',[ForeignKey<'integrity_reports_session_id_fkey','session_id','exam_sessions'>,PersonFK<'integrity_reports','decided_by'>]>
  exam_events: Table<ExamEvent,'session_id'|'seq'|'type',[ForeignKey<'exam_events_session_id_fkey','session_id','exam_sessions'>]>
  test_attempts: Table<Attempt,'test_id'|'student_id'|'answers'|'auto_score'|'status',[ForeignKey<'test_attempts_test_id_fkey','test_id','tests'>,PersonFK<'test_attempts','student_id'>]>
  escalations: Table<Escalation,keyof Learner|'question',[GroupFK<'escalations'>,PersonFK<'escalations','student_id'>]>
  practice_sessions: Table<Practice,keyof Learner|'mode'|'topic'|'input_summary',[GroupFK<'practice_sessions'>,PersonFK<'practice_sessions','student_id'>]>
  activity_events: Table<Event,keyof Learner|'event_type',[GroupFK<'activity_events'>,PersonFK<'activity_events','student_id'>]>
  skill_mastery: Table<Mastery,keyof Learner|'skill',[GroupFK<'skill_mastery'>,PersonFK<'skill_mastery','student_id'>]>
  weekly_reflections: Table<Reflection,keyof Learner|'week_start',[GroupFK<'weekly_reflections'>,PersonFK<'weekly_reflections','student_id'>]>
  writing_baselines: Table<Created & Learner & { source_id: string; features: Json },keyof Learner|'source_id'|'features',[GroupFK<'writing_baselines'>,PersonFK<'writing_baselines','student_id'>]>
  test_seb_keys: Table<{ test_id: string; config_key: string; created_at: string },'test_id'|'config_key',[ForeignKey<'test_seb_keys_test_id_fkey','test_id','tests'>]>
  voice_baselines: Table<Learner & { session_id: string; question_id: string; features: Json; created_at: string },keyof Learner|'session_id'|'question_id'|'features',[GroupFK<'voice_baselines'>,PersonFK<'voice_baselines','student_id'>,ForeignKey<'voice_baselines_session_id_fkey','session_id','exam_sessions'>]>
  consents: Table<Consent,'student_id'|'kind'|'granted'|'policy_version',[PersonFK<'consents','student_id'>]>
  study_plan_items: Table<StudyPlanItem,keyof Learner|'week_start'|'day'|'skill'|'minutes',[GroupFK<'study_plan_items'>,PersonFK<'study_plan_items','student_id'>]>
  teacher_llm_settings: Table<TeacherLlmSettings,'teacher_id'|'preset'|'base_url'|'model_smart'|'model_fast'|'key_ciphertext'|'key_iv'|'key_tag'|'key_version'|'key_last4',[PersonFK<'teacher_llm_settings','teacher_id'>]>
  llm_usage: Table<LlmUsageRow,'group_id'|'day'|'source',[GroupFK<'llm_usage'>]>
  llm_student_usage: Table<Learner & { day: string; calls: number },keyof Learner|'day',[GroupFK<'llm_student_usage'>,PersonFK<'llm_student_usage','student_id'>]>
  llm_self_usage: Table<LlmSelfUsageRow,'student_id'|'day',[PersonFK<'llm_self_usage','student_id'>]>
  knowledge_items: Table<KnowledgeItemRow,'slug'|'language'|'level_system'|'display_level'|'kind'|'title_vi'|'author_id'>
  exercise_sets: Table<ExerciseSetRow,'slug'|'language'|'level_system'|'display_level'|'skill'|'title_vi'|'author_id'>
  questions: Table<QuestionRow,'slug'|'exercise_set_id'|'language'|'level_system'|'display_level'|'question_type'|'prompt_vi'|'author_id',[{
    foreignKeyName: 'questions_exercise_set_id_fkey'
    columns: ['exercise_set_id']
    isOneToOne: false
    referencedRelation: 'exercise_sets'
    referencedColumns: ['id']
  }]>
  exercise_attempts: Table<ExerciseAttemptRow,'student_id'>
  vocab_memory: Table<{ student_id: string; knowledge_item_id: string; box: number; reviewed_at: string },'student_id'|'knowledge_item_id'|'box'>
  exercise_responses: Table<ExerciseResponseRow,'attempt_id'|'question_id'|'student_id'|'submitted_answer'|'grade_status',[{
    foreignKeyName: 'exercise_responses_attempt_id_fkey'
    columns: ['attempt_id']
    isOneToOne: false
    referencedRelation: 'exercise_attempts'
    referencedColumns: ['id']
  }, {
    foreignKeyName: 'exercise_responses_question_id_fkey'
    columns: ['question_id']
    isOneToOne: false
    referencedRelation: 'questions'
    referencedColumns: ['id']
  }]>
  lesson_hints: Table<LessonHint,'group_id'|'author_id'|'body',[GroupFK<'lesson_hints'>,PersonFK<'lesson_hints','author_id'>]>
  student_memory: Table<StudentMemory,keyof Learner,[GroupFK<'student_memory'>,PersonFK<'student_memory','student_id'>]>
  practice_sets: Table<PracticeSet,'group_id'|'material_id'|'kind',[GroupFK<'practice_sets'>, {
    foreignKeyName: 'practice_sets_material_fkey'
    columns: ['material_id','group_id']; isOneToOne: false; referencedRelation: 'materials'; referencedColumns: ['id','group_id']
  }]>
  mewmew_messages: Table<MewmewMessage,keyof Learner|'context_key'|'role'|'content',[GroupFK<'mewmew_messages'>,PersonFK<'mewmew_messages','student_id'>]>
  tutor_messages: Table<TutorMessage,keyof Learner|'role'|'content',[GroupFK<'tutor_messages'>,PersonFK<'tutor_messages','student_id'>]>
}
export type Row<T extends keyof Tables> = Tables[T]['Row']
type Rpc<Args, Returns> = { Args: Args; Returns: Returns }
export type Database = {
  public: {
    Tables: Tables
    Views: Record<never, never>
    Functions: {
      join_group: Rpc<{ p_code: string },{ group_id: string; status: MembershipStatus }[]>
      preview_group_invite: Rpc<{ p_code: string },Pick<Group, 'name' | 'language'>[]>
      save_material: Rpc<{ p_group_id: string; p_title: string; p_file_url: string; p_file_type: string; p_chunks: string[]; p_chunk_meta?: { page?: number; start_ms?: number; end_ms?: number }[]; p_kind?: MaterialKind; p_duration_seconds?: number | null },string>
      create_test_with_questions: Rpc<{
        p_group_id: string; p_title: string; p_description: string; p_due_date: string | null; p_time_limit_mins: number | null
        p_is_published: boolean; p_questions: Json; p_sections?: Json; p_settings?: Json
      },string>
      run_retention: Rpc<Record<string, never>,{ finalized: number; events_deleted: number; mewmew_deleted: number; old_recordings: string[] }>
      record_consent: Rpc<{ p_kind: ConsentKind; p_granted: boolean; p_version: string },null>
      begin_test: Rpc<{ p_test_id: string },string | null>
      begin_practice: Rpc<{ p_id: string; p_group_id: string },string>
      list_test_questions: Rpc<{ p_test_id: string },Omit<Question,'correct_answer'|'rubric'|'section_id'>[]>
      start_exam: Rpc<{ p_test_id: string; p_client_kind: ExamSession['client_kind']; p_student_id?: string },ExamSession>
      exam_questions: Rpc<{ p_session_id: string; p_student_id?: string },ExamQuestion[]>
      save_exam_answers: Rpc<{ p_session_id: string; p_answers: Json; p_student_id?: string; p_page?: string; p_seq?: number },string>
      use_exam_audio_play: Rpc<{ p_session_id: string; p_section_id: string; p_student_id?: string },number>
      save_exam_recording: Rpc<{ p_session_id: string; p_question_id: string; p_ext: string; p_transcript?: string | null; p_student_id?: string },string>
      resume_exam: Rpc<{ p_session_id: string },'active' | 'submitted'>
      record_exam_events: Rpc<{ p_student_id: string; p_session_id: string; p_events: Json; p_ip: string | null; p_user_agent: string | null },ExamTelemetryResult>
      submit_test: Rpc<{ p_test_id: string; p_answers: Json; p_student_id?: string },string>
      delete_test: Rpc<{ p_test_id: string },string[]>
      fix_answer_key: Rpc<{ p_question_id: string; p_correct_answer: string },number>
      grade_attempt: Rpc<{ p_attempt_id: string; p_score: number },undefined>
      aim_progress: Rpc<{ p_aim_id: string; p_student_id: string },AimProgress[]>
      bump_llm_usage: Rpc<{ p_group_id: string; p_source: LlmUsageSource; p_cap: number; p_owner_cap?: number | null; p_global_cap?: number | null },boolean>
      bump_student_llm_usage: Rpc<{ p_group_id: string; p_student_id: string; p_cap: number },boolean>
      add_llm_tokens: Rpc<{ p_group_id: string; p_source: LlmUsageSource; p_prompt: number; p_completion: number },undefined>
      add_stt_usage: Rpc<{ p_group_id: string; p_seconds: number },undefined>
      bump_self_learn_llm_usage: Rpc<{ p_student_id: string; p_student_cap: number; p_global_cap: number },boolean>
      add_self_llm_tokens: Rpc<{ p_student_id: string; p_prompt: number; p_completion: number },undefined>
      storage_quota_left: Rpc<{ p_group_id: string; p_bytes: number },boolean | null>
      save_self_learn_attempt: Rpc<{
        p_student_id: string; p_exercise_set_id: string | null; p_score: number; p_correct_count: number; p_total_count: number; p_responses: Json; p_attempt_id?: string
      },string>
      save_practice: Rpc<{
        p_id: string; p_group_id: string; p_student_id: string; p_mode: PracticeMode; p_topic: string; p_input_summary: string
        p_duration_seconds: number; p_ai_feedback: Json; p_score: number | null; p_skill: string; p_mastery: number
      },string>
      refund_student_llm_usage: Rpc<{ p_group_id: string; p_student_id: string },undefined>
      refund_self_learn_llm_usage: Rpc<{ p_student_id: string },undefined>
      reveals_answer: Rpc<{ p_student_id: string; p_attempt_id: string; p_question_id: string | null; p_texts: string[] },boolean[]>
      refund_exam_recording: Rpc<{ p_session_id: string },undefined>
      upsert_question_answers: Rpc<{ p_rows: Json },number>
      get_question_answers: Rpc<{ p_question_ids: string[] },{
        question_id: string; version: number; accepted_answers: string[]; normalizer_profile: 'en-US' | 'zh-CN' | 'exact'
        static_explanation_vi: string; distractor_notes_vi: Json
      }[]>
      group_aim_progress: Rpc<{ p_group_id: string },(AimProgress & AimPeriodSummary & LearnerProgressKey)[]>
      active_test_lock: Rpc<Record<string, never>,boolean>
      bump_stt_upload: Rpc<{ p_teacher_id: string; p_cap: number; p_global_cap: number },boolean>
      search_chunks: Rpc<{ p_group_id: string; p_words: string[]; p_parts: string[]; p_folded?: string[]; p_limit?: number },{
        id: string; material_id: string; chunk_index: number; content: string; page: number | null; start_ms: number | null
      }[]>
      match_chunks: Rpc<{ p_group_id: string; p_embedding: string; p_model: string; p_limit?: number },{
        id: string; material_id: string; chunk_index: number; content: string; page: number | null; start_ms: number | null; similarity: number
      }[]>
      material_visible: Rpc<{ p_material: string },boolean>
      save_chunk_embeddings: Rpc<{ p_material_id: string; p_model: string; p_embeddings: string[] },number>
      my_test_review: Rpc<{ p_attempt_id: string },{
        question_id: string; order_index: number; question_type: QuestionType; prompt: string
        options: Json; my_answer: string | null; is_correct: boolean | null
      }[]>
      my_materials: Rpc<{ p_group_id: string },{
        id: string; title: string; kind: MaterialKind; duration_seconds: number | null; release_at: string | null
        prerequisite_id: string | null; prerequisite_title: string | null; unlocked: boolean; completed: boolean
        file_url: string | null; created_at: string
      }[]>
    }
    Enums: Record<never, never>
    CompositeTypes: Record<never, never>
  }
}
type LearnerProgressKey = { aim_id: string; student_id: string }
