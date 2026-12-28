-- Run once in the SQL Editor of a fresh Supabase project.
begin;

create schema learning_private;
create extension if not exists vector with schema extensions;
create extension if not exists pg_trgm with schema extensions;
revoke all on schema learning_private from public, anon, authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null check (role in ('teacher', 'student')),
  created_at timestamptz not null default now(),
  nickname text constraint profiles_nickname_length check (char_length(nickname) between 1 and 50)
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  language text not null default 'English' check (char_length(btrim(language)) between 1 and 80),
  join_code text collate "C" not null unique default left(gen_random_uuid()::text, 8)
    check (join_code ~ '^([A-Z0-9]{6}|[a-z0-9]{8})$'),
  -- M6-01: 'approval' makes new joiners pending; null expiry = link never expires; locked = no new members.
  join_mode text not null default 'auto' constraint groups_join_mode_check check (join_mode in ('auto', 'approval')),
  invite_expires_at timestamptz,
  locked boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.memberships (
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  -- Only 'active' grants access. Removing keeps the row, so a removed student rejoins as 'pending'.
  status text not null default 'active' constraint memberships_status_check check (status in ('pending', 'active', 'removed')),
  primary key (group_id, student_id)
);

create table public.aims (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null default '' check (char_length(description) <= 2000),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  target_tests integer not null default 0 check (target_tests between 0 and 100000),
  target_min_score numeric not null default 0 check (target_min_score between 0 and 100),
  target_listening integer not null default 0 check (target_listening between 0 and 100000),
  target_writing integer not null default 0 check (target_writing between 0 and 100000),
  target_speaking_mins integer not null default 0 check (target_speaking_mins between 0 and 100000),
  -- Targets apply to each period: the whole span (once), each VN day (daily) or each Monday–Sunday week (weekly).
  cadence text not null default 'once' constraint aims_cadence_check check (cadence in ('once', 'daily', 'weekly')),
  created_at timestamptz not null default now(),
  check (target_tests + target_listening + target_writing + target_speaking_mins > 0),
  constraint aims_cadence_span check (
    cadence = 'once'
    or (cadence = 'daily' and end_date - start_date <= 365)
    or (cadence = 'weekly' and end_date - start_date <= 370)
  )
);

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 255),
  file_url text not null unique,
  file_type text not null check (btrim(file_type) <> ''),
  created_at timestamptz not null default now(),
  -- M6-03 drip release: release_at null = released now; prerequisite = a material of the same group to complete first.
  kind text not null default 'document' constraint materials_kind_check check (kind in ('document', 'audio', 'video', 'transcript')),
  release_at timestamptz,
  prerequisite_id uuid,
  duration_seconds integer constraint materials_duration_check check (duration_seconds >= 0),
  unique (id, group_id),
  check (split_part(file_url, '/', 1) = group_id::text and split_part(file_url, '/', 2) <> ''),
  constraint materials_prerequisite_not_self check (prerequisite_id <> id),
  constraint materials_prerequisite_fkey foreign key (prerequisite_id, group_id)
    references public.materials(id, group_id) on delete set null (prerequisite_id)
);

create table public.material_chunks (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  material_id uuid not null,
  chunk_index integer not null check (chunk_index > 0),
  content text not null check (btrim(content) <> ''),
  fts tsvector generated always as (to_tsvector('pg_catalog.simple'::regconfig, content)) stored,
  -- P1-01: null when no embeddings endpoint is configured; only rows of the current embedding_model are searched.
  embedding extensions.vector(768),
  embedding_model text,
  -- M6-03: where the chunk sits in the source, for citations (PDF page / audio-video timestamps).
  page integer,
  start_ms integer,
  end_ms integer,
  foreign key (material_id, group_id) references public.materials(id, group_id) on delete cascade,
  unique (material_id, chunk_index),
  constraint material_chunks_place_check check (page > 0 and start_ms >= 0 and end_ms >= start_ms)
);

-- M6-03: written only by POST /api/materials/complete (service_role); unlocks materials that list this one as prerequisite.
create table public.material_completions (
  material_id uuid not null,
  group_id uuid not null,
  student_id uuid not null references public.profiles(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (material_id, student_id),
  constraint material_completions_material_fkey foreign key (material_id, group_id)
    references public.materials(id, group_id) on delete cascade
);

create table public.tests (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text not null default '' check (char_length(description) <= 2000),
  due_date timestamptz,
  time_limit_mins integer check (time_limit_mins between 1 and 1440),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  shuffle_questions boolean not null default false,
  shuffle_options boolean not null default false,
  lockdown text not null default 'off'
    constraint tests_lockdown_check check (lockdown in ('off', 'web', 'strict')),
  violation_policy text not null default 'warn'
    constraint tests_violation_policy_check check (violation_policy in ('log', 'warn', 'lock', 'submit')),
  max_violations integer not null default 3
    constraint tests_max_violations_check check (max_violations between 1 and 100)
);

-- Parts of an exam with their own time limit, reading passage or listening audio (M7-01).
create table public.test_sections (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.tests(id) on delete cascade,
  order_index integer not null check (order_index > 0),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  time_limit_mins integer check (time_limit_mins between 1 and 1440),
  passage text check (char_length(passage) <= 20000),
  audio_path text check (char_length(audio_path) <= 500),
  max_plays integer check (max_plays between 1 and 5),
  unique (test_id, order_index),
  unique (id, test_id)
);

-- gap_fill keeps a JSON array of per-blank answers in correct_answer; essay and speaking are graded by rubric.
create table public.test_questions (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.tests(id) on delete cascade,
  order_index integer not null check (order_index > 0),
  question_type text not null constraint test_questions_question_type_check
    check (question_type in ('mcq', 'short_answer', 'gap_fill', 'reading', 'listening', 'speaking', 'essay')),
  prompt text not null check (char_length(btrim(prompt)) between 1 and 4000),
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array'),
  correct_answer text check (char_length(correct_answer) <= 2000),
  rubric text check (char_length(rubric) <= 4000),
  points numeric not null default 1 check (points > 0 and points <= 1000),
  section_id uuid,
  unique (test_id, order_index),
  -- Composite key: a question only sits in a section of its own test.
  constraint test_questions_section_fkey
    foreign key (section_id, test_id) references public.test_sections (id, test_id) on delete cascade,
  constraint test_questions_answer_key_check check (
    (question_type in ('essay', 'speaking') and correct_answer is null)
    or (question_type not in ('essay', 'speaking') and correct_answer is not null and btrim(correct_answer) <> '')
  )
);

create table public.test_attempts (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.tests(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  auto_score numeric not null check (auto_score between 0 and 100),
  ai_feedback jsonb not null default '{}',
  teacher_score numeric check (teacher_score between 0 and 100),
  status text not null check (status in ('submitted', 'graded')),
  submitted_at timestamptz not null default now(),
  unique (test_id, student_id)
);

-- One exam session per student and test (M7-01). Only RPCs and the server write; order_seed is server-made.
create table public.exam_sessions (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.tests(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'locked', 'submitted', 'expired')),
  client_kind text not null check (client_kind in ('web', 'seb', 'native')),
  order_seed bigint not null,
  started_at timestamptz not null,
  deadline timestamptz,
  ip inet,
  user_agent text check (char_length(user_agent) <= 1000),
  device_hash text check (char_length(device_hash) <= 200),
  last_seq integer not null default 0 check (last_seq >= 0),
  last_heartbeat_at timestamptz,
  violations integer not null default 0 check (violations >= 0),
  -- M7-04: autosaved answers (save_exam_answers), merged into the attempt by submit_test.
  draft_answers jsonb not null default '{}',
  draft_page uuid, -- the page load and number of the newest autosave: an older one arriving late must not win
  draft_seq integer,
  -- M7-05: question id → object path in exam-recordings, written only by save_exam_recording.
  recordings jsonb not null default '{}',
  recording_uploads integer not null default 0 constraint exam_sessions_recording_uploads_check check (recording_uploads >= 0),
  -- M8-10: the teacher who last reopened this session after a violation lock, and when (resume_exam).
  unlocked_at timestamptz,
  unlocks timestamptz[] not null default '{}', -- every reopening: none of those locks is the student's silence
  unlocked_by uuid constraint exam_sessions_unlocked_by_fkey references public.profiles(id) on delete set null,
  unique (test_id, student_id)
);

create table public.exam_audio_plays (
  session_id uuid not null references public.exam_sessions(id) on delete cascade,
  section_id uuid not null references public.test_sections(id) on delete cascade,
  plays_used integer not null default 0 check (plays_used between 0 and 5),
  primary key (session_id, section_id)
);

-- M8-04: telemetry of an exam session. Only record_exam_events writes (called by /api/exam/telemetry with the service
-- role after the student and consent checks). Client events have seq > 0; server signals use fixed seq -1, -2, -3,
-- so each is stored at most once per session.
create table public.exam_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.exam_sessions(id) on delete cascade,
  seq integer not null,
  type text not null check (type in (
    'heartbeat', 'visibility_hidden', 'blur', 'fullscreen_exit', 'copy', 'paste', 'cut', 'contextmenu',
    'devtools_key', 'print_key', 'text_injection', 'ip_change', 'device_change', 'parallel_session'
  )),
  client_at timestamptz,
  server_at timestamptz not null default now(),
  ip inet,
  user_agent text check (char_length(user_agent) <= 1000),
  meta jsonb not null default '{}' check (jsonb_typeof(meta) = 'object'),
  constraint exam_events_seq_source check ((seq > 0) = (type not in ('ip_change', 'device_change', 'parallel_session'))),
  unique (session_id, seq)
);

create table public.escalations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 4000),
  ai_context text not null default '' check (char_length(ai_context) <= 8000),
  teacher_reply text check (char_length(btrim(teacher_reply)) between 1 and 5000),
  status text not null default 'open' check (status in ('open', 'answered')),
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (status = 'open' and teacher_reply is null and answered_at is null)
    or (status = 'answered' and teacher_reply is not null and answered_at is not null)
  )
);

create table public.practice_sessions (
  id uuid primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null constraint practice_sessions_mode_check check (mode in ('listening', 'speaking', 'writing', 'image', 'reading')),
  topic text not null check (char_length(btrim(topic)) between 1 and 600),
  input_summary text not null check (char_length(btrim(input_summary)) between 1 and 6000),
  ai_feedback jsonb not null default '{}',
  score numeric check (score between 0 and 100),
  duration_seconds integer not null default 0 check (duration_seconds between 0 and 14400),
  created_at timestamptz not null default now()
);

create table public.activity_events (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null constraint activity_events_event_type_check
    check (event_type in ('test_completed', 'listening_done', 'speaking_done', 'writing_done', 'doc_question', 'reflection_done', 'mewmew_question', 'reading_done')),
  numeric_value numeric not null default 1,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.skill_mastery (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  skill text not null check (skill in ('listening', 'speaking', 'reading', 'writing', 'grammar_vocab')),
  mastery_prob numeric not null default 0 check (mastery_prob between 0 and 1),
  updated_at timestamptz not null default now(),
  unique (group_id, student_id, skill)
);

create table public.weekly_reflections (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  plan_goals jsonb not null default '[]' check (jsonb_typeof(plan_goals) = 'array')
    constraint weekly_reflections_plan_goals_size check (octet_length(plan_goals::text) <= 200000),
  reflection_chat jsonb not null default '[]',
  strengths text not null default '' check (char_length(strengths) <= 3000),
  weaknesses text not null default '' check (char_length(weaknesses) <= 3000),
  next_week_action text not null default '' check (char_length(next_week_action) <= 3000),
  created_at timestamptz not null default now(),
  unique (group_id, student_id, week_start)
);

-- M8-11: the student's day-by-day plan for one week. Built by code (src/lib/progress/planner.ts) through
-- POST /api/plan; whether an item is done is computed from activity_events/material_completions when read.
create table public.study_plan_items (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  day date not null,
  skill text not null check (skill in ('listening', 'speaking', 'reading', 'writing')),
  material_id uuid references public.materials(id) on delete set null,
  minutes integer not null check (minutes between 5 and 240),
  created_at timestamptz not null default now(),
  constraint study_plan_items_day_in_week check (day between week_start and week_start + 6),
  unique (group_id, student_id, day)
);

-- M8-01: consent records (rule 13). Insert-only: the latest row per (student, kind) is the current answer and the
-- history stays as evidence. Written only through record_consent; students read their own rows.
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('exam_telemetry', 'voice_baseline', 'writing_baseline')),
  granted boolean not null,
  policy_version text not null check (char_length(policy_version) between 1 and 40),
  created_at timestamptz not null default now()
);

-- M8-08: Safe Exam Browser Config Key of a lockdown='strict' test. Only service_role reads it (src/lib/exam/seb.ts):
-- whoever knows the key can forge SEB's request header, so no student, and no browser, ever gets it.
create table public.test_seb_keys (
  test_id uuid primary key references public.tests(id) on delete cascade,
  config_key text not null check (config_key ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

-- M8-06: writing-style features (src/lib/integrity/style.ts) of a student's writing practice, kept only with their
-- writing_baseline consent and deleted when it is withdrawn. Never the text itself. Only the server reads it.
create table public.writing_baselines (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  source_id uuid not null unique references public.practice_sessions(id) on delete cascade,
  features jsonb not null check (jsonb_typeof(features) = 'object'),
  created_at timestamptz not null default now()
);

-- M8-07: speech-timing features (src/lib/integrity/speech.ts: pace, pauses) of a student's spoken exam answers, kept only
-- with their voice_baseline consent and deleted when it is withdrawn. Never audio or a voice print. Only the server reads it.
create table public.voice_baselines (
  session_id uuid not null references public.exam_sessions(id) on delete cascade,
  question_id uuid not null references public.test_questions(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  features jsonb not null constraint voice_baselines_features_check check (jsonb_typeof(features) = 'object'),
  created_at timestamptz not null default now(),
  primary key (session_id, question_id)
);
create index voice_baselines_student_idx on public.voice_baselines (student_id, created_at desc);
alter table public.voice_baselines enable row level security;

-- M8-05 + M8-10: integrity report of one ended or locked proctored exam session. score, level, signals and insufficient
-- come from code (src/lib/integrity/score.ts, rule 13); explanation is the LLM rephrasing the stored signals. Only the
-- server writes. teacher_decision records the teacher's judgement and never changes the attempt or its score.
create table public.integrity_reports (
  session_id uuid primary key references public.exam_sessions(id) on delete cascade,
  score integer not null constraint integrity_reports_score_check check (score >= 0),
  level text not null constraint integrity_reports_level_check check (level in ('low', 'medium', 'high')),
  signals jsonb not null default '[]' constraint integrity_reports_signals_check check (jsonb_typeof(signals) = 'array'),
  insufficient jsonb not null default '[]' constraint integrity_reports_insufficient_check check (jsonb_typeof(insufficient) = 'array'),
  explanation text constraint integrity_reports_explanation_check check (char_length(explanation) <= 2500),
  computed_at timestamptz not null default now(),
  teacher_decision text constraint integrity_reports_decision_check check (teacher_decision in ('cleared', 'warned', 'invalidated')),
  teacher_note text constraint integrity_reports_note_check check (char_length(teacher_note) <= 2000),
  decided_at timestamptz,
  decided_by uuid references public.profiles(id) on delete set null
);
alter table public.integrity_reports enable row level security;

-- Teacher-supplied LLM keys (C-13). Only the server (service_role) reads or writes; no grant to authenticated.
create table public.teacher_llm_settings (
  teacher_id uuid primary key references public.profiles(id) on delete cascade,
  preset text not null check (preset ~ '^[a-z0-9_-]{1,40}$'),
  base_url text not null check (base_url ~ '^https://[^\s/?#@]+(/[^\s?#]*)?$' and char_length(base_url) <= 300),
  model_smart text not null check (char_length(btrim(model_smart)) between 1 and 200),
  model_fast text not null check (char_length(btrim(model_fast)) between 1 and 200),
  model_vision text check (model_vision is null or char_length(btrim(model_vision)) between 1 and 200),
  daily_cap_per_group integer not null default 100 check (daily_cap_per_group between 1 and 5000),
  key_ciphertext text not null check (key_ciphertext ~ '^[A-Za-z0-9+/]+={0,2}$' and char_length(key_ciphertext) <= 4096),
  key_iv text not null check (key_iv ~ '^[A-Za-z0-9+/]{16}$'),
  key_tag text not null check (key_tag ~ '^[A-Za-z0-9+/]{22}==$'),
  key_version smallint not null check (key_version >= 1),
  key_last4 text not null check (char_length(key_last4) between 0 and 4),
  status text not null default 'unverified' check (status in ('unverified', 'ok', 'invalid', 'quota_exhausted')),
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Daily AI usage per group and key source; day is the Asia/Ho_Chi_Minh date computed in code.
create table public.llm_usage (
  group_id uuid not null references public.groups(id) on delete cascade,
  day date not null,
  source text not null check (source in ('teacher', 'trial')),
  calls integer not null default 0 check (calls >= 0),
  prompt_tokens bigint not null default 0 check (prompt_tokens >= 0),
  completion_tokens bigint not null default 0 check (completion_tokens >= 0),
  stt_calls integer not null default 0 constraint llm_usage_stt_calls_check check (stt_calls >= 0),
  stt_seconds integer not null default 0 constraint llm_usage_stt_seconds_check check (stt_seconds >= 0),
  primary key (group_id, day, source)
);

-- Per-student daily AI calls (C-14). Written only by bump_student_llm_usage; nobody reads it directly.
create table public.llm_student_usage (
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  calls integer not null default 0 check (calls >= 0),
  primary key (group_id, student_id, day)
);

-- Audio a teacher sent to the platform's speech-to-text per day. Written only by bump_stt_upload; exam recordings have
-- their own limit per session (save_exam_recording).
create table learning_private.stt_uploads (
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  calls integer not null default 0 check (calls >= 0),
  primary key (teacher_id, day)
);

-- Isolated self-learning daily AI quota (Phase B). Written only by bump_self_learn_llm_usage / add_self_llm_tokens.
create table public.llm_self_usage (
  student_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  calls integer not null default 0 check (calls >= 0),
  prompt_tokens bigint not null default 0 check (prompt_tokens >= 0),
  completion_tokens bigint not null default 0 check (completion_tokens >= 0),
  primary key (student_id, day)
);

-- Tutor chat history (C-24). Written only by /api/chat with the server client; each student reads only their own.
create table public.tutor_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  role text not null constraint tutor_messages_role_check check (role in ('user', 'assistant')),
  content text not null constraint tutor_messages_content_check check (char_length(content) between 1 and 6000),
  response_type text constraint tutor_messages_response_type_check
    check (response_type in ('answer', 'escalated', 'refused', 'offtopic', 'no_ai')),
  citations jsonb not null default '[]',
  created_at timestamptz not null default now()
);

-- Mewmew chat history (M9-02a). Written only by /api/mewmew with the server client; context_key is one exercise, one conversation.
-- Never holds the exercise text, the student's draft or pasted material. run_retention deletes rows after 30 days.
create table public.mewmew_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  context_key text not null constraint mewmew_messages_context_key_check check (char_length(context_key) between 1 and 120),
  role text not null constraint mewmew_messages_role_check check (role in ('user', 'assistant')),
  content text not null constraint mewmew_messages_content_check check (char_length(content) between 1 and 4000),
  response_type text constraint mewmew_messages_response_type_check
    check (response_type in ('chat', 'answer', 'refused', 'offtopic', 'no_source')),
  citations jsonb not null default '[]',
  created_at timestamptz not null default now()
);

-- Teacher hints for Mewmew (M9-02b): for the class, one material or one test question. Students read them as written.
create table public.lesson_hints (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  material_id uuid,
  question_id uuid references public.test_questions(id) on delete cascade,
  body text not null constraint lesson_hints_body_check check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  constraint lesson_hints_one_target check (num_nonnulls(material_id, question_id) <= 1),
  constraint lesson_hints_material_fkey foreign key (material_id, group_id)
    references public.materials(id, group_id) on delete cascade
);

-- What Mewmew remembers about a student in one class (M9-02c): the explanation style they chose and the question types
-- they keep getting wrong (computed by code). Written only by the server; no free text.
create table public.student_memory (
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  explain_style text not null default 'steps'
    constraint student_memory_style_check check (explain_style in ('short', 'steps', 'examples')),
  use_weak_points boolean not null default true,
  weak_points jsonb not null default '[]'
    constraint student_memory_weak_points_check check (jsonb_typeof(weak_points) = 'array'),
  weak_points_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (group_id, student_id)
);

-- M9-03 B: teacher-generated practice sets (questions & keywords) shared across the class. Written only by service_role.
create table public.practice_sets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  material_id uuid not null,
  kind text not null constraint practice_sets_kind_check check (kind in ('questions', 'keywords')),
  status text not null default 'draft' constraint practice_sets_status_check check (status in ('draft', 'published')),
  items jsonb not null default '[]' constraint practice_sets_items_check check (jsonb_typeof(items) = 'array'),
  answers jsonb not null default '{}' constraint practice_sets_answers_check check (jsonb_typeof(answers) = 'object'),
  updated_at timestamptz not null default now(),
  constraint practice_sets_material_kind_key unique (material_id, kind),
  constraint practice_sets_material_fkey foreign key (material_id, group_id)
    references public.materials(id, group_id) on delete cascade
);

-- S2-01: highlights, notes and the pinned AI explanation of one student on one material. Written only by the server
-- (/api/annotations, service_role) after auth + membership + material_visible + exam-lock checks (rules 2, 12, 14).
create table public.student_annotations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  material_id uuid not null,
  chunk_index integer,
  page integer constraint student_annotations_page_check check (page is null or page > 0),
  -- 'text': {"part":0,"start":120,"end":165}; 'pdf': {"page":3,"rects":[[x,y,w,h]],"prefix":"…","suffix":"…"}
  anchor_kind text not null constraint student_annotations_anchor_kind_check check (anchor_kind in ('text', 'pdf')),
  anchor jsonb not null constraint student_annotations_anchor_check
    check (jsonb_typeof(anchor) = 'object' and octet_length(anchor::text) <= 4000),
  quote text not null constraint student_annotations_quote_check check (btrim(quote) <> '' and char_length(quote) <= 500),
  color text not null default 'yellow' constraint student_annotations_color_check check (color in ('yellow', 'green', 'blue', 'pink')),
  note text not null default '' constraint student_annotations_note_check check (char_length(note) <= 2000),
  -- The thread lives in mewmew_messages (context_key = 'ann:' || id); this copy reopens it at 0 tokens after 30 days.
  last_ai_summary text constraint student_annotations_summary_check
    check (last_ai_summary is null or char_length(last_ai_summary) <= 2000),
  last_ai_citations jsonb not null default '[]' constraint student_annotations_citations_check
    check (jsonb_typeof(last_ai_citations) = 'array' and octet_length(last_ai_citations::text) <= 4000),
  ai_asked_count integer not null default 0 constraint student_annotations_ai_asked_check check (ai_asked_count >= 0),
  -- Id made on the device: a one-time upload of localStorage highlights (M9-03) never creates duplicates.
  client_key text constraint student_annotations_client_key_check check (client_key is null or char_length(client_key) between 1 and 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_annotations_client_key unique (student_id, material_id, client_key),
  constraint student_annotations_material_fkey foreign key (material_id, group_id)
    references public.materials(id, group_id) on delete cascade,
  constraint student_annotations_chunk_fkey foreign key (material_id, chunk_index)
    references public.material_chunks(material_id, chunk_index) on delete set null (chunk_index)
);

-- S2-01: concepts of a class (vocab, grammar, skill, topic) and their edges to chunks, hints, questions and annotations.
-- Both written only by the server, by code (0 tokens).
create table public.knowledge_concepts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  slug text not null constraint knowledge_concepts_slug_check check (btrim(slug) <> '' and char_length(slug) <= 120),
  label text not null constraint knowledge_concepts_label_check check (btrim(label) <> '' and char_length(label) <= 160),
  kind text not null default 'topic' constraint knowledge_concepts_kind_check check (kind in ('vocab', 'grammar', 'skill', 'topic')),
  short_explain text constraint knowledge_concepts_explain_check check (short_explain is null or char_length(short_explain) <= 600),
  created_at timestamptz not null default now(),
  constraint knowledge_concepts_group_slug_key unique (group_id, slug),
  constraint knowledge_concepts_id_group_key unique (id, group_id)
);

create table public.concept_links (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  concept_id uuid not null,
  target_kind text not null constraint concept_links_target_kind_check check (target_kind in ('chunk', 'hint', 'question', 'annotation')),
  target_id uuid not null,
  source text not null default 'auto' constraint concept_links_source_check check (source in ('teacher', 'practice_set', 'auto', 'student')),
  weight real not null default 1.0 constraint concept_links_weight_check check (weight > 0 and weight <= 5.0),
  created_at timestamptz not null default now(),
  constraint concept_links_target_key unique (concept_id, target_kind, target_id),
  constraint concept_links_concept_fkey foreign key (concept_id, group_id)
    references public.knowledge_concepts(id, group_id) on delete cascade
);

-- Starts are kept separate from results. A start must never appear as a completion.
create table learning_private.test_starts (
  test_id uuid not null references public.tests(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  started_at timestamptz not null,
  deadline timestamptz,
  primary key (test_id, student_id)
);

create table learning_private.practice_starts (
  id uuid primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  started_at timestamptz not null default clock_timestamp()
);

create index groups_teacher_id_idx on public.groups (teacher_id);
create index memberships_student_id_idx on public.memberships (student_id, group_id);
create index aims_group_id_idx on public.aims (group_id, end_date);
create index materials_group_id_idx on public.materials (group_id, created_at);
create index material_chunks_group_id_idx on public.material_chunks (group_id, chunk_index);
create index material_chunks_fts_idx on public.material_chunks using gin (fts);
create index tests_group_id_idx on public.tests (group_id, created_at);
create index test_attempts_student_idx on public.test_attempts (student_id, submitted_at);
create index exam_sessions_student_idx on public.exam_sessions (student_id, status);
create index escalations_group_id_idx on public.escalations (group_id, student_id, created_at);
create index practice_sessions_progress_idx on public.practice_sessions (group_id, student_id, created_at);
create index llm_usage_day_idx on public.llm_usage (day, source);
create index llm_self_usage_day_idx on public.llm_self_usage (day);
create index consents_student_idx on public.consents (student_id, kind, created_at desc);
create index writing_baselines_student_idx on public.writing_baselines (student_id, created_at desc);
create index tutor_messages_owner_idx on public.tutor_messages (group_id, student_id, created_at desc);
create index mewmew_messages_owner_idx on public.mewmew_messages (group_id, student_id, context_key, created_at desc);
create index lesson_hints_group_idx on public.lesson_hints (group_id, created_at);
create index practice_sets_group_idx on public.practice_sets (group_id, material_id);
create index student_annotations_student_mat_idx
  on public.student_annotations (student_id, material_id, created_at desc);
create index student_annotations_heatmap_idx
  on public.student_annotations (group_id, material_id, chunk_index);
create index concept_links_target_idx on public.concept_links (group_id, target_kind, target_id);
create index concept_links_concept_idx on public.concept_links (group_id, concept_id, target_kind);
create index activity_events_group_id_idx on public.activity_events (group_id, student_id, created_at);

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.memberships enable row level security;
alter table public.aims enable row level security;
alter table public.materials enable row level security;
alter table public.material_chunks enable row level security;
alter table public.material_completions enable row level security;
alter table public.tests enable row level security;
alter table public.test_questions enable row level security;
alter table public.test_attempts enable row level security;
alter table public.test_sections enable row level security;
alter table public.exam_sessions enable row level security;
alter table public.exam_audio_plays enable row level security;
alter table public.exam_events enable row level security;
alter table public.escalations enable row level security;
alter table public.practice_sessions enable row level security;
alter table public.activity_events enable row level security;
alter table public.skill_mastery enable row level security;
alter table public.weekly_reflections enable row level security;
alter table public.study_plan_items enable row level security;
alter table public.consents enable row level security;
alter table public.test_seb_keys enable row level security;
alter table public.writing_baselines enable row level security;
alter table public.teacher_llm_settings enable row level security;
alter table public.llm_usage enable row level security;
alter table public.llm_student_usage enable row level security;
alter table public.tutor_messages enable row level security;
alter table public.mewmew_messages enable row level security;
alter table public.lesson_hints enable row level security;
alter table public.student_memory enable row level security;
alter table public.student_annotations enable row level security;
alter table public.knowledge_concepts enable row level security;
alter table public.concept_links enable row level security;
alter table learning_private.test_starts enable row level security;
alter table learning_private.practice_starts enable row level security;

create function learning_private.is_group_teacher(p_group_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.groups g join public.profiles p on p.id = g.teacher_id
    where g.id = p_group_id and p.id = (select auth.uid()) and p.role = 'teacher'
  );
$$;

create function learning_private.is_group_student(p_group_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m join public.profiles p on p.id = m.student_id
    where m.group_id = p_group_id and m.status = 'active' and p.id = (select auth.uid()) and p.role = 'student'
  );
$$;

-- SEC-01: is_group_student for a named student (the exam RPCs act for the student the server names).
create function learning_private.is_active_student(p_group_id uuid, p_student_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m join public.profiles p on p.id = m.student_id
    where m.group_id = p_group_id and m.status = 'active' and p.id = p_student_id and p.role = 'student'
  );
$$;

-- SEC-01 (audit HIGH-1): the student an exam RPC acts for. The server (service role) names them after its own SEB and
-- consent checks (src/lib/exam/seb.ts requireExamAccess); any other caller is auth.uid() and reaches only lockdown='off'.
create function learning_private.exam_student(p_test_id uuid, p_student_id uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.role() = 'service_role' then
    if p_student_id is null then
      raise insufficient_privilege using message = 'p_student_id is required for a server call.';
    end if;
    return p_student_id;
  end if;
  if exists (select 1 from public.tests t where t.id = p_test_id and t.lockdown <> 'off') then
    raise insufficient_privilege using message = 'Bài thi có giám sát chỉ làm được ở trang làm bài.';
  end if;
  return auth.uid();
end;
$$;

-- Pending students count too: the teacher needs the applicant's name to approve. A removed student keeps their name on the
-- work they left (owner decision 2026-12-27); a rejected applicant who left none is hidden again.
create function learning_private.is_teacher_of_student(p_student_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.memberships m
    join public.groups g on g.id = m.group_id
    join public.profiles t on t.id = g.teacher_id
    join public.profiles s on s.id = m.student_id
    where s.id = p_student_id and s.role = 'student' and (m.status in ('active', 'pending')
        or exists (select 1 from public.test_attempts a join public.tests x on x.id = a.test_id where a.student_id = s.id and x.group_id = g.id)
        or exists (select 1 from public.exam_sessions e join public.tests x on x.id = e.test_id where e.student_id = s.id and x.group_id = g.id)
        or exists (select 1 from public.escalations q where q.student_id = s.id and q.group_id = g.id))
      and t.id = (select auth.uid()) and t.role = 'teacher'
  );
$$;

-- Rule 14: the group teacher sees every material; an active student only released ones whose prerequisite they completed.
-- Rule 12: a started test or an active/locked exam session locks the AI routes (423).
-- shortcut: an untimed test or exam locks for 3 hours from its start; M7-07 moves the routes to exam_sessions.status.
-- A session locked by the violation policy may be resumed with its time given back (resume_exam), so it locks past its deadline.
-- A removed student can neither submit nor resume, so the lock ends with the membership.
-- shortcut: 24 hours at most, so a forgotten session does not block studying for good; a later resume is not covered.
create function public.active_test_lock() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from learning_private.test_starts s
    join public.tests t on t.id = s.test_id
    where s.student_id = (select auth.uid()) and learning_private.is_active_student(t.group_id, s.student_id)
      and not exists (select 1 from public.test_attempts a where a.test_id = s.test_id and a.student_id = s.student_id)
      and now() < least(coalesce(s.deadline, s.started_at + interval '3 hours'), coalesce(t.due_date, 'infinity'::timestamptz))
  ) or exists (
    select 1 from public.exam_sessions e
    join public.tests t on t.id = e.test_id
    where e.student_id = (select auth.uid()) and learning_private.is_active_student(t.group_id, e.student_id) and (
      (e.status = 'active' and now() < coalesce(e.deadline, e.started_at + interval '3 hours'))
      or (e.status = 'locked' and now() < least(e.started_at + interval '24 hours', coalesce(t.due_date, 'infinity'::timestamptz)))
    )
  );
$$;

create function public.material_visible(p_material uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.materials m
    where m.id = p_material and (
      learning_private.is_group_teacher(m.group_id)
      or (learning_private.is_group_student(m.group_id)
        and not public.active_test_lock() -- rule 12: no course material while an exam is open
        and (m.release_at is null or m.release_at <= now())
        and (m.prerequisite_id is null or exists (
          select 1 from public.material_completions c
          where c.material_id = m.prerequisite_id and c.student_id = (select auth.uid())
        )))
    )
  );
$$;

-- M9-02b: the caller's test with this question is over for them, by the rule of my_test_review (graded and past the due date).
-- Without it a question hint would be readable before the exam.
create function learning_private.review_open(p_question_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.test_questions q
    join public.tests t on t.id = q.test_id
    join public.test_attempts a on a.test_id = t.id
    where q.id = p_question_id and a.student_id = (select auth.uid()) and learning_private.is_group_student(t.group_id)
      and a.status = 'graded' and t.due_date is not null and t.due_date <= now()
  );
$$;

create function learning_private.question_review_open(p_question_id uuid, p_group_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.test_questions q
    join public.tests t on t.id = q.test_id
    join public.test_attempts a on a.test_id = t.id
    where q.id = p_question_id and t.group_id = p_group_id
      and a.student_id = (select auth.uid()) and learning_private.is_group_student(p_group_id)
      and a.status = 'graded' and t.due_date is not null and t.due_date <= now()
  );
$$;

create function public.record_consent(p_kind text, p_granted boolean, p_version text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student') then
    raise insufficient_privilege;
  end if;
  -- The same choice sent again adds no row, and only 50 changes a day are kept; withdrawing always goes through.
  if (select row(c.granted, c.policy_version) is distinct from row(p_granted, p_version) from (select 1) one
      left join lateral (select granted, policy_version from public.consents
        where student_id = (select auth.uid()) and kind = p_kind order by created_at desc, id desc limit 1) c on true) then
    if p_granted and (select count(*) from public.consents c
        where c.student_id = (select auth.uid()) and c.created_at > now() - interval '1 day') >= 50 then
      raise exception 'Bạn đã đổi lựa chọn đồng ý quá nhiều lần hôm nay. Hãy thử lại vào ngày mai.';
    end if;
    insert into public.consents (student_id, kind, granted, policy_version, created_at)
    values ((select auth.uid()), p_kind, p_granted, p_version, clock_timestamp()); -- the latest row decides, also within one transaction
  end if;
  -- Withdrawing a baseline consent deletes the samples kept under it (M8-06, M8-07), however it is called.
  if p_kind = 'writing_baseline' and not p_granted then
    delete from public.writing_baselines w where w.student_id = (select auth.uid()); -- destructive: ok (runtime only: the student withdrew consent, rule 13; running this migration deletes nothing)
  elsif p_kind = 'voice_baseline' and not p_granted then
    delete from public.voice_baselines v where v.student_id = (select auth.uid()); -- destructive: ok (runtime only: the student withdrew consent, rule 13; running this migration deletes nothing)
  end if;
end;
$$;

-- M6-06: a student's material list with lock state. Locked materials show only title and reason, never content or file.
create function public.my_materials(p_group_id uuid)
returns table (
  id uuid, title text, kind text, duration_seconds integer, release_at timestamptz,
  prerequisite_id uuid, prerequisite_title text, unlocked boolean, completed boolean, file_url text, created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select m.id, m.title, m.kind, m.duration_seconds, m.release_at, m.prerequisite_id, p.title,
    v.unlocked, c.material_id is not null,
    case when v.unlocked then m.file_url end, m.created_at
  from public.materials m
  left join public.materials p on p.id = m.prerequisite_id
  left join public.material_completions c on c.material_id = m.id and c.student_id = (select auth.uid())
  cross join lateral (select public.material_visible(m.id) as unlocked) v
  where m.group_id = p_group_id and learning_private.is_group_student(p_group_id)
  order by m.created_at;
$$;

create function learning_private.create_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    nullif(btrim(left(new.raw_user_meta_data ->> 'full_name', 100)), ''), -- the browser signs up directly, no route checks it
    case when new.raw_user_meta_data ->> 'role' = 'teacher' then 'teacher' else 'student' end
  );
  return new;
end;
$$;

create policy profiles_from_auth on public.profiles for insert to supabase_auth_admin with check (true);
grant insert (id, full_name, role) on public.profiles to supabase_auth_admin;

create trigger on_auth_user_created
after insert on auth.users for each row execute function learning_private.create_profile();

create function learning_private.trim_outer(p_value text) returns text
language sql immutable strict set search_path = '' as $$
  -- Whitespace recognized by JavaScript String.trim().
  select btrim(p_value, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
$$;

-- A gap_fill key or answer as a JSON array; anything malformed counts as no blanks instead of failing the submit.
create function learning_private.blank_list(p_value text) returns jsonb
language plpgsql immutable set search_path = '' as $$
begin
  return case when jsonb_typeof(p_value::jsonb) = 'array' then p_value::jsonb else '[]'::jsonb end;
exception when others then
  return '[]'::jsonb;
end;
$$;

-- True when the answer equals one of the accepted answers in the key, separated by "|" or a new line (matchesShortAnswer).
-- What a phone keyboard changes without the student noticing never decides an answer: curly quotes, Unicode form, width,
-- repeated spaces, case. Mirrored by normalizeShortAnswer (src/lib/tests/grading.ts).
create function learning_private.fold_answer(p_value text) returns text
language sql immutable strict set search_path = '' as $$
  select lower(btrim(regexp_replace(
    -- Quotes before NFKC, which splits an acute accent into a space and a mark.
    normalize(translate(p_value, U&'\2019\2018\0060\00B4\02BC\2032', ''''''''''''''), NFKC),
    U&'[\0009-\000D\0020\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]+', ' ', 'g')));
$$;

create function learning_private.accepts_answer(p_key text, p_answer text) returns boolean
language sql immutable set search_path = '' as $$
  select exists (
    select 1 from regexp_split_to_table(p_key, E'[|\n]') k(value)
    where learning_private.fold_answer(k.value) <> ''
      and learning_private.fold_answer(k.value) = learning_private.fold_answer(p_answer)
  );
$$;

-- Share (0..1) of a question's points an answer earns, null for rubric-graded essay/speaking. Same rules as
-- gradeObjectiveAttempt (src/lib/tests/grading.ts): mcq, and reading/listening with options, by exact option text;
-- short_answer and option-less reading/listening by accepts_answer; gap_fill per blank, partial credit.
create function learning_private.answer_share(p_type text, p_options jsonb, p_key text, p_answer text) returns numeric
language sql immutable set search_path = '' as $$
  select case
    when p_type in ('essay', 'speaking') then null
    when p_type = 'gap_fill' then (
      select coalesce(avg(case when jsonb_typeof(a.value) = 'string'
        and learning_private.accepts_answer(k.value #>> '{}', a.value #>> '{}') then 1 else 0 end), 0)
      from jsonb_array_elements(learning_private.blank_list(p_key)) with ordinality k(value, n)
      left join jsonb_array_elements(learning_private.blank_list(p_answer)) with ordinality a(value, n) on a.n = k.n
    )
    when p_type = 'mcq' or (p_type in ('reading', 'listening') and jsonb_array_length(p_options) > 0) then
      case when p_key = p_answer then 1 else 0 end
    else case when learning_private.accepts_answer(p_key, p_answer) then 1 else 0 end
  end::numeric;
$$;

-- Answers keyed by lowercase question id of p_test_id, each a string of at most 10000 characters.
create function learning_private.checked_answers(p_test_id uuid, p_answers jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if jsonb_typeof(p_answers) is distinct from 'object' then
    raise exception 'Câu trả lời không hợp lệ.';
  end if;
  if (select count(*) from jsonb_each(p_answers)) > 80 or exists (
    select 1 from jsonb_each(p_answers) a(question_id, answer)
    where jsonb_typeof(a.answer) <> 'string' or char_length(a.answer #>> '{}') > 10000
      or not exists (
        select 1 from public.test_questions q where q.test_id = p_test_id and q.id::text = lower(a.question_id collate "C")
      )
  ) then
    raise exception 'Câu trả lời không hợp lệ.';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_answers) as k(question_id)
    group by lower(k.question_id collate "C") having count(*) > 1
  ) then
    raise exception 'Câu trả lời không hợp lệ.';
  end if;
  return (select coalesce(jsonb_object_agg(lower(a.question_id collate "C"), a.answer), '{}'::jsonb)
    from jsonb_each(p_answers) a(question_id, answer));
end;
$$;

create function learning_private.normalize_join_code(p_code text) returns text
language sql immutable strict set search_path = '' as $$
  select case
    when code collate "C" ~ '^[A-Za-z0-9]{6}$' then upper(code collate "C")
    when code collate "C" ~ '^[A-Za-z0-9]{8}$' then lower(code collate "C")
  end
  from (select learning_private.trim_outer(p_code) as code) trimmed;
$$;

create function public.join_group(p_code text)
returns table (group_id uuid, status text)
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  target public.groups%rowtype;
  member_status text;
begin
  if not exists (select 1 from public.profiles p where p.id = caller_id and p.role = 'student') then
    raise insufficient_privilege;
  end if;

  select * into target from public.groups g where g.join_code = learning_private.normalize_join_code(p_code);
  if not found then
    raise exception 'invalid join code';
  end if;

  -- Members and open requests keep their state; a lock or an expired link only stops new requests.
  select m.status into member_status from public.memberships m
  where m.group_id = target.id and m.student_id = caller_id;
  if member_status in ('active', 'pending') then
    return query select target.id, member_status;
    return;
  end if;
  if target.locked then
    raise exception 'class locked';
  end if;
  if target.invite_expires_at is not null and target.invite_expires_at <= now() then
    raise exception 'invite expired';
  end if;

  -- A removed student never gets back in silently: the teacher approves again, whatever the join mode.
  member_status := case when target.join_mode = 'approval' or member_status = 'removed' then 'pending' else 'active' end;
  insert into public.memberships as m (group_id, student_id, status, joined_at)
  values (target.id, caller_id, member_status, now())
  on conflict on constraint memberships_pkey do update set status = excluded.status, joined_at = excluded.joined_at
  where m.status = 'removed';
  return query select target.id, member_status;
end;
$$;

create function public.preview_group_invite(p_code text)
returns table(name text, language text)
language sql stable security definer set search_path = '' as $$
  select g.name, g.language
  from public.groups g
  where g.join_code = learning_private.normalize_join_code(p_code)
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'student'
    );
$$;

create function public.save_material(
  p_group_id uuid, p_title text, p_file_url text, p_file_type text, p_chunks text[],
  p_chunk_meta jsonb default '[]', p_kind text default 'document', p_duration_seconds integer default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  material_id_saved uuid;
begin
  if not learning_private.is_group_teacher(p_group_id) then
    raise insufficient_privilege;
  end if;

  if p_file_url is null or split_part(p_file_url, '/', 1) <> p_group_id::text
    or split_part(p_file_url, '/', 2) = '' then
    raise exception 'Đường dẫn tài liệu không hợp lệ.';
  end if;
  -- Teachers can call this directly: only a file the server uploaded (inside the storage quota) becomes a material, once.
  if not exists (select 1 from storage.objects o where o.bucket_id = 'materials' and o.name = p_file_url)
    or exists (select 1 from public.materials m where m.file_url = p_file_url) then
    raise exception 'Đường dẫn tài liệu không hợp lệ.';
  end if;
  if (select sum(char_length(chunk.content)) from unnest(p_chunks) as chunk(content)) > 2000000 then
    raise exception 'Tài liệu quá dài.';
  end if;
  if coalesce(cardinality(p_chunks), 0) = 0 or array_ndims(p_chunks) <> 1
    or exists (select 1 from unnest(p_chunks) as chunk(content) where nullif(btrim(chunk.content), '') is null) then
    raise exception 'Tài liệu cần có nội dung.';
  end if;
  if jsonb_typeof(coalesce(p_chunk_meta, '[]')) <> 'array' then
    raise exception 'Vị trí đoạn không hợp lệ.';
  end if;

  insert into public.materials (group_id, uploader_id, title, file_url, file_type, kind, duration_seconds)
  values (p_group_id, auth.uid(), btrim(p_title), p_file_url, p_file_type, coalesce(p_kind, 'document'), p_duration_seconds)
  returning id into material_id_saved;

  -- M6-04: element i of p_chunk_meta ({page?, start_ms?, end_ms?}) describes chunk i; missing elements leave the place null.
  insert into public.material_chunks (material_id, group_id, chunk_index, content, page, start_ms, end_ms)
  select material_id_saved, p_group_id, chunk.position::integer, chunk.content,
    (place.meta ->> 'page')::integer, (place.meta ->> 'start_ms')::integer, (place.meta ->> 'end_ms')::integer
  from unnest(p_chunks) with ordinality as chunk(content, position)
  cross join lateral (select coalesce(p_chunk_meta, '[]') -> (chunk.position::integer - 1) as meta) as place;

  return material_id_saved;
end;
$$;

create function public.create_test_with_questions(
  p_group_id uuid, p_title text, p_description text, p_due_date timestamptz,
  p_time_limit_mins integer, p_is_published boolean, p_questions jsonb,
  p_sections jsonb default '[]', p_settings jsonb default '{}'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  test_id_created uuid;
  item record;
  kind text;
  choices jsonb;
  answer_key text;
  section_ids uuid[] := '{}';
  section_no integer;
  new_section uuid;
begin
  if not learning_private.is_group_teacher(p_group_id) then
    raise insufficient_privilege;
  end if;
  if jsonb_typeof(p_questions) is distinct from 'array' then
    raise exception 'Đề kiểm tra cần danh sách câu hỏi.';
  end if;
  if jsonb_array_length(p_questions) not between 1 and 80 then
    raise exception 'Đề kiểm tra cần từ 1 đến 80 câu hỏi.';
  end if;
  -- Fields have their own limits; together they would still allow several MB a test.
  if char_length(p_questions::text) + char_length(coalesce(p_sections, '[]')::text) > 500000 then
    raise exception 'Đề kiểm tra quá dài. Hãy rút gọn đoạn đọc hoặc tách thành nhiều đề.';
  end if;
  if jsonb_typeof(coalesce(p_sections, '[]')) <> 'array' or jsonb_array_length(coalesce(p_sections, '[]')) > 20
    or jsonb_typeof(coalesce(p_settings, '{}')) <> 'object' then
    raise exception 'Phần thi hoặc cài đặt đề không hợp lệ.';
  end if;

  -- M7-03: shuffle, lockdown and violation settings; table checks reject values outside their sets.
  insert into public.tests (group_id, creator_id, title, description, due_date, time_limit_mins, is_published,
    shuffle_questions, shuffle_options, lockdown, violation_policy, max_violations)
  values (p_group_id, auth.uid(), btrim(p_title), p_description, p_due_date, p_time_limit_mins, p_is_published,
    coalesce((p_settings ->> 'shuffle_questions')::boolean, false), coalesce((p_settings ->> 'shuffle_options')::boolean, false),
    coalesce(p_settings ->> 'lockdown', 'off'), coalesce(p_settings ->> 'violation_policy', 'warn'),
    coalesce((p_settings ->> 'max_violations')::integer, 3))
  returning id into test_id_created;

  -- Sections in order; a listening section's audio must sit in this group's folder of the exam-audio bucket.
  for item in select * from jsonb_array_elements(coalesce(p_sections, '[]')) with ordinality as s(value, position)
  loop
    if jsonb_typeof(item.value -> 'title') is distinct from 'string'
      or (item.value ->> 'audio_path' is not null
        and item.value ->> 'audio_path' !~ ('^' || p_group_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp3|wav)$')) then
      raise exception 'Phần thi không hợp lệ.';
    end if;
    insert into public.test_sections (test_id, order_index, title, time_limit_mins, passage, audio_path, max_plays)
    values (test_id_created, item.position::integer, learning_private.trim_outer(item.value ->> 'title'),
      (item.value ->> 'time_limit_mins')::integer, nullif(item.value ->> 'passage', ''), item.value ->> 'audio_path',
      case when item.value ->> 'audio_path' is not null then coalesce((item.value ->> 'max_plays')::integer, 2) end)
    returning id into new_section;
    section_ids := section_ids || new_section;
  end loop;

  for item in select * from jsonb_array_elements(p_questions) with ordinality as q(value, position)
  loop
    kind := item.value ->> 'question_type';
    choices := coalesce(item.value -> 'options', '[]'::jsonb);
    answer_key := case when kind not in ('essay', 'speaking') then learning_private.trim_outer(item.value ->> 'correct_answer') end;
    section_no := (item.value ->> 'section')::integer;
    if jsonb_typeof(item.value -> 'prompt') is distinct from 'string'
      or jsonb_typeof(item.value -> 'points') is distinct from 'number'
      or jsonb_typeof(choices) <> 'array'
      or (kind not in ('essay', 'speaking') and jsonb_typeof(item.value -> 'correct_answer') is distinct from 'string')
      or (item.value ? 'rubric' and jsonb_typeof(item.value -> 'rubric') is distinct from 'string')
      or (section_no is not null and section_no not between 1 and coalesce(cardinality(section_ids), 0)) then
      raise exception 'Thông tin câu hỏi không hợp lệ.';
    end if;
    if jsonb_array_length(choices) > 12 or exists (
      select 1 from jsonb_array_elements(choices) c(value)
      where jsonb_typeof(c.value) <> 'string'
        or char_length(learning_private.trim_outer(c.value #>> '{}')) not between 1 and 1000
    ) then
      raise exception 'Lựa chọn trắc nghiệm không hợp lệ.';
    end if;
    -- mcq, and reading/listening that offer options, are graded by option text (M7-02): the key must be one option.
    if (kind = 'mcq' or (kind in ('reading', 'listening') and jsonb_array_length(choices) > 0)) and (
      jsonb_array_length(choices) < 2 or not (choices ? answer_key)
      or jsonb_array_length(choices) <> (select count(distinct c.value) from jsonb_array_elements(choices) c(value))
    ) then
      raise exception 'Câu trắc nghiệm cần các lựa chọn khác nhau và đáp án khớp một lựa chọn.';
    end if;
    -- Nested so the jsonb cast only ever runs on a gap_fill key (SQL does not promise short-circuit evaluation).
    if kind = 'gap_fill' then
      if jsonb_typeof(answer_key::jsonb) <> 'array' or jsonb_array_length(answer_key::jsonb) = 0 then
        raise exception 'Câu điền chỗ trống cần đáp án cho từng ô.';
      end if;
    end if;

    insert into public.test_questions (test_id, order_index, question_type, prompt, options, correct_answer, rubric, points, section_id)
    values (
      test_id_created, item.position::integer, kind, learning_private.trim_outer(item.value ->> 'prompt'),
      choices, answer_key, nullif(learning_private.trim_outer(item.value ->> 'rubric'), ''), (item.value ->> 'points')::numeric,
      section_ids[section_no]
    );
  end loop;
  return test_id_created;
end;
$$;

-- M8-04 audit: retired. A test runs only through start_exam (/api/exam), so a student has one timer per test; a
-- test_starts row made before this still submits until its deadline (submit_attempt).
create function public.begin_test(p_test_id uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
begin
  raise insufficient_privilege;
end;
$$;

-- The teacher's view of a test's questions (no keys). M8-04 audit: students get questions only from exam_questions,
-- inside their exam session.
create function public.list_test_questions(p_test_id uuid)
returns table (id uuid, test_id uuid, order_index integer, question_type text, prompt text, options jsonb, points numeric)
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.tests t where t.id = p_test_id and learning_private.is_group_teacher(t.group_id)
  ) then
    raise insufficient_privilege;
  end if;

  return query
  select q.id, q.test_id, q.order_index, q.question_type, q.prompt, q.options, q.points
  from public.test_questions q where q.test_id = p_test_id order by q.order_index;
end;
$$;

-- M7-04 submit body, now for a given student so record_exam_events can auto-submit (policy 'submit'). Callers check
-- the student's membership first. A proctored test (lockdown <> 'off') is submitted only through its exam session.
create function learning_private.submit_attempt(p_test_id uuid, p_student_id uuid, p_answers jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  exam public.tests%rowtype;
  exam_session public.exam_sessions%rowtype;
  in_exam boolean;
  deadline_at timestamptz;
  submitted timestamptz;
  answers_by_id jsonb;
  earned_points numeric;
  total_points numeric;
  final_auto_score numeric;
  has_essay boolean;
  attempt_id_created uuid;
begin
  select * into exam from public.tests t where t.id = p_test_id;
  if not found or not exam.is_published or p_student_id is null then
    raise insufficient_privilege;
  end if;

  -- Serialize attempts for this student/test pair before checking submission and time.
  select * into exam_session from public.exam_sessions s
  where s.test_id = p_test_id and s.student_id = p_student_id for update;
  in_exam := found;
  if in_exam then
    if exam_session.status = 'submitted' then
      raise unique_violation using message = 'Bài kiểm tra đã được nộp.';
    end if;
    if exam_session.status <> 'active' then
      raise exception 'Phiên thi không còn mở.';
    end if;
    deadline_at := exam_session.deadline;
  else
    if exam.lockdown <> 'off' then
      raise exception 'Bài thi có giám sát chỉ làm và nộp được ở trang làm bài.';
    end if;
    select s.deadline into deadline_at from learning_private.test_starts s
    where s.test_id = p_test_id and s.student_id = p_student_id for update;
    if not found then
      raise exception 'Hãy bắt đầu bài kiểm tra trước khi nộp.';
    end if;
  end if;
  if exists (select 1 from public.test_attempts a where a.test_id = p_test_id and a.student_id = p_student_id) then
    raise unique_violation using message = 'Bài kiểm tra đã được nộp.';
  end if;
  submitted := clock_timestamp();
  if submitted >= least(deadline_at, exam.due_date) then
    if not in_exam then
      raise exception 'Bài kiểm tra đã hết hạn.';
    end if;
    -- The exam page submits itself at the deadline: only answers autosaved in time count.
    p_answers := '{}';
    submitted := least(deadline_at, exam.due_date);
  end if;

  answers_by_id := learning_private.checked_answers(p_test_id, p_answers);
  if in_exam then
    answers_by_id := exam_session.draft_answers || answers_by_id;
    update public.exam_sessions s set status = 'submitted' where s.id = exam_session.id;
  end if;

  select sum(q.points), bool_or(q.question_type in ('essay', 'speaking')),
    coalesce(sum(q.points * learning_private.answer_share(q.question_type, q.options, q.correct_answer, answers_by_id ->> q.id::text)), 0)
  into total_points, has_essay, earned_points
  from public.test_questions q where q.test_id = p_test_id;
  if total_points is null then
    raise exception 'Bài kiểm tra chưa có câu hỏi.';
  end if;
  final_auto_score := round(100 * earned_points / total_points, 2);

  insert into public.test_attempts (test_id, student_id, answers, auto_score, status, submitted_at)
  values (p_test_id, p_student_id, answers_by_id, final_auto_score, case when has_essay then 'submitted' else 'graded' end, submitted)
  returning id into attempt_id_created;

  insert into public.activity_events (group_id, student_id, event_type, metadata, created_at)
  values (
    exam.group_id, p_student_id, 'test_completed',
    jsonb_build_object('test_id', p_test_id, 'attempt_id', attempt_id_created), submitted
  );
  return attempt_id_created;
end;
$$;

-- The student (learning_private.exam_student) must be in the test's group; the body is learning_private.submit_attempt.
create function public.submit_test(p_test_id uuid, p_answers jsonb, p_student_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := learning_private.exam_student(p_test_id, p_student_id);
begin
  if not exists (
    select 1 from public.tests t
    where t.id = p_test_id and t.is_published and learning_private.is_active_student(t.group_id, caller_id)
  ) then
    raise insufficient_privilege;
  end if;
  return learning_private.submit_attempt(p_test_id, caller_id, p_answers);
end;
$$;

create function public.grade_attempt(p_attempt_id uuid, p_score numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare
  group_id_found uuid;
begin
  select t.group_id into group_id_found
  from public.test_attempts a join public.tests t on t.id = a.test_id where a.id = p_attempt_id;
  if not found or not learning_private.is_group_teacher(group_id_found) then
    raise insufficient_privilege;
  end if;
  if p_score is null or not (p_score between 0 and 100) then
    raise exception 'Điểm toàn bài phải từ 0 đến 100.';
  end if;
  update public.test_attempts a set teacher_score = p_score, status = 'graded' where a.id = p_attempt_id;
end;
$$;

-- A teacher removes a test nobody has started; a started one stays, with its answers. Returns the audio files no other
-- test uses, for the server to remove from Storage.
create function public.delete_test(p_test_id uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  audio text[];
begin
  -- The row lock makes a student who is just starting wait; their session then fails on the deleted test.
  perform 1 from public.tests t where t.id = p_test_id and learning_private.is_group_teacher(t.group_id) for update;
  if not found then
    raise insufficient_privilege;
  end if;
  if exists (select 1 from public.exam_sessions s where s.test_id = p_test_id)
    or exists (select 1 from public.test_attempts a where a.test_id = p_test_id)
    or exists (select 1 from learning_private.test_starts s where s.test_id = p_test_id) then
    raise exception 'Đã có học viên làm bài này nên không xóa được.';
  end if;
  select coalesce(array_agg(distinct s.audio_path), '{}') into audio from public.test_sections s
  where s.test_id = p_test_id and s.audio_path is not null
    and not exists (select 1 from public.test_sections o where o.audio_path = s.audio_path and o.test_id <> p_test_id);
  delete from public.tests t where t.id = p_test_id; -- destructive: ok (the teacher's own test, never started; owner request 2026-12-28; runtime only)
  return audio;
end;
$$;

-- A teacher corrects the key of an objective question; every submitted attempt is graded again with the rules of
-- submit_attempt. teacher_score is the teacher's own decision and stays. Returns how many automatic scores changed.
create function public.fix_answer_key(p_question_id uuid, p_correct_answer text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  question public.test_questions%rowtype;
  answer_key text := learning_private.trim_outer(p_correct_answer);
  changed integer;
begin
  select q.* into question from public.test_questions q join public.tests t on t.id = q.test_id
  where q.id = p_question_id and learning_private.is_group_teacher(t.group_id);
  if not found then
    raise insufficient_privilege;
  end if;
  if question.question_type in ('essay', 'speaking') then
    raise exception 'Câu tự luận và câu nói không có đáp án để sửa.';
  end if;
  if coalesce(answer_key, '') = '' then
    raise exception 'Hãy nhập đáp án.';
  end if;
  if (question.question_type = 'mcq' or (question.question_type in ('reading', 'listening') and jsonb_array_length(question.options) > 0))
    and not (question.options ? answer_key) then
    raise exception 'Đáp án phải là một trong các lựa chọn.';
  end if;
  if question.question_type = 'gap_fill' and (
    jsonb_array_length(learning_private.blank_list(answer_key)) <> jsonb_array_length(learning_private.blank_list(question.correct_answer))
    or exists (select 1 from jsonb_array_elements(learning_private.blank_list(answer_key)) b(value)
      where jsonb_typeof(b.value) <> 'string' or btrim(b.value #>> '{}') = '')
  ) then
    raise exception 'Câu điền chỗ trống cần đáp án cho từng ô.';
  end if;

  -- One correction at a time per test. submit_attempt locks its session first, so a submission under way finishes and is
  -- graded again below, and a later one waits and reads the new key.
  perform 1 from public.tests t where t.id = question.test_id for no key update;
  perform 1 from public.exam_sessions s where s.test_id = question.test_id order by s.id for update;
  update public.test_questions q set correct_answer = answer_key where q.id = p_question_id;

  with graded as (
    select a.id, round(100 * coalesce(sum(q.points * learning_private.answer_share(
      q.question_type, q.options, q.correct_answer, a.answers ->> q.id::text)), 0) / sum(q.points), 2) as score
    from public.test_attempts a join public.test_questions q on q.test_id = a.test_id
    where a.test_id = question.test_id group by a.id
  )
  update public.test_attempts a set auto_score = g.score from graded g where g.id = a.id and a.auto_score <> g.score;
  get diagnostics changed = row_count;
  return changed;
end;
$$;

create function public.begin_practice(p_id uuid, p_group_id uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  started timestamptz;
begin
  if not learning_private.is_group_student(p_group_id) then
    raise insufficient_privilege;
  end if;
  if p_id is null then
    raise exception 'Mã buổi luyện không hợp lệ.';
  end if;
  if exists (
    select 1 from public.practice_sessions p
    where p.id = p_id and (p.student_id <> caller_id or p.group_id <> p_group_id)
  ) then
    raise unique_violation using message = 'Mã buổi luyện đã được sử dụng.';
  end if;

  insert into learning_private.practice_starts (id, group_id, student_id)
  values (p_id, p_group_id, caller_id) on conflict (id) do nothing;

  select s.started_at into started from learning_private.practice_starts s
  where s.id = p_id and s.group_id = p_group_id and s.student_id = caller_id;
  if not found then
    raise unique_violation using message = 'Mã buổi luyện đã được sử dụng.';
  end if;
  return started;
end;
$$;

-- Caps escalations per student per group per rolling day (no-AI mode and direct inserts alike).
-- Definer: during an exam the student cannot read their own escalations, and the count must still see them.
create function learning_private.limit_escalations() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.escalations e
      where e.group_id = new.group_id and e.student_id = new.student_id and e.created_at > now() - interval '1 day') >= 30 then
    raise exception 'Bạn đã gửi 30 câu hỏi cho giáo viên trong 24 giờ qua. Hãy chờ giáo viên trả lời trước khi gửi thêm.';
  end if;
  return new;
end;
$$;

create trigger limit_escalations
before insert on public.escalations for each row execute function learning_private.limit_escalations();

-- At most N rows per parent, optionally per rolling interval: arguments are the column, N and the interval.
-- Teachers write these tables directly, and the free database holds 500 MB for everybody.
create function learning_private.limit_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
declare used integer;
begin
  -- One at a time per parent, or parallel requests would all see the old count.
  perform pg_advisory_xact_lock(hashtextextended('rows:' || tg_table_name || ':' || (to_jsonb(new) ->> tg_argv[0]), 0));
  execute format('select count(*) from %I.%I t where t.%I = $1 and ($2 is null or t.created_at > now() - $2)',
    tg_table_schema, tg_table_name, tg_argv[0])
  into used using (to_jsonb(new) ->> tg_argv[0])::uuid, tg_argv[2]::interval;
  if used >= tg_argv[1]::integer then
    if tg_argv[2] is not null then
      raise exception 'Bạn đã tạo % mục trong 24 giờ qua. Hãy thử lại sau.', tg_argv[1];
    end if;
    raise exception 'Đã đạt giới hạn % mục. Hãy liên hệ quản trị viên nếu cần thêm.', tg_argv[1];
  end if;
  return new;
end;
$$;
create trigger limit_rows before insert on public.groups
for each row execute function learning_private.limit_rows('teacher_id', '100');
create trigger limit_rows before insert on public.aims
for each row execute function learning_private.limit_rows('group_id', '300');
create trigger limit_rows before insert on public.lesson_hints
for each row execute function learning_private.limit_rows('group_id', '500');
create trigger limit_rows before insert on public.tests
for each row execute function learning_private.limit_rows('creator_id', '40', '1 day');

-- S2-01 D6 backstop for the route cap: at most 100 annotations per student and material (serialized, after-row for batch inserts).
create function learning_private.limit_annotations() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('ann:' || new.student_id::text || ':' || new.material_id::text, 0));
  if (select count(*) from public.student_annotations a
      where a.student_id = new.student_id and a.material_id = new.material_id) > 100 then
    raise exception 'annotation_limit' using errcode = '23514', hint = 'At most 100 annotations per student and material.';
  end if;
  return new;
end;
$$;

create trigger limit_annotations
after insert or update of student_id, material_id on public.student_annotations
for each row execute function learning_private.limit_annotations();

create function learning_private.log_practice_completion() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.mode in ('listening', 'speaking', 'writing', 'reading') then
    insert into public.activity_events (group_id, student_id, event_type, numeric_value, metadata, created_at)
    values (
      new.group_id, new.student_id, new.mode || '_done',
      case when new.mode = 'speaking' then new.duration_seconds::numeric / 60 else 1 end,
      jsonb_build_object('practice_session_id', new.id), new.created_at
    );
  end if;
  return new;
end;
$$;

create trigger log_practice_completion
after insert on public.practice_sessions for each row execute function learning_private.log_practice_completion();

-- Progress inside one VN-local date window [p_from, p_to].
create function learning_private.calculate_window_progress(
  p_aim_id uuid, p_student_id uuid, p_from date, p_to date
)
returns table (tests integer, listening integer, writing integer, speaking_mins numeric, percent numeric)
language sql stable set search_path = '' as $$
  with target as (
    select a.*,
      p_from::timestamp at time zone 'Asia/Ho_Chi_Minh' as starts_at,
      (p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh' as ends_before
    from public.aims a where a.id = p_aim_id
  ),
  totals as (
    select a.*,
      (select count(*)::integer
       from public.test_attempts ta join public.tests t on t.id = ta.test_id
       where t.group_id = a.group_id and ta.student_id = p_student_id and ta.status = 'graded'
         and coalesce(ta.teacher_score, ta.auto_score) >= a.target_min_score
         and ta.submitted_at >= a.starts_at and ta.submitted_at < a.ends_before) as tests_done,
      practice.listening_done, practice.writing_done, practice.minutes_spoken
    from target a
    cross join lateral (
      select count(*) filter (where p.mode = 'listening')::integer as listening_done,
        count(*) filter (where p.mode = 'writing')::integer as writing_done,
        coalesce(sum(p.duration_seconds) filter (where p.mode = 'speaking'), 0)::numeric / 60 as minutes_spoken
      from public.practice_sessions p
      where p.group_id = a.group_id and p.student_id = p_student_id
        and p.created_at >= a.starts_at and p.created_at < a.ends_before
    ) practice
  )
  select t.tests_done, t.listening_done, t.writing_done, t.minutes_spoken,
    (select coalesce(100 * avg(least(1, metric.done / metric.goal)), 0)
     from (values
       (t.tests_done::numeric, t.target_tests),
       (t.listening_done::numeric, t.target_listening),
       (t.writing_done::numeric, t.target_writing),
       (t.minutes_spoken, t.target_speaking_mins)
     ) metric(done, goal)
     where metric.goal > 0)
  from totals t;
$$;

-- All periods of an aim, 0-based. Weeks run Monday–Sunday, clipped to the aim's dates.
create function learning_private.aim_periods(p_aim_id uuid)
returns table (period_index integer, period_start date, period_end date)
language sql stable set search_path = '' as $$
  select (row_number() over (order by span.starts) - 1)::integer, span.starts, span.ends
  from public.aims a
  cross join lateral (
    select a.start_date as starts, a.end_date as ends
    where a.cadence = 'once'
    union all
    select a.start_date + day_offset, a.start_date + day_offset
    from generate_series(0, a.end_date - a.start_date) day_offset
    where a.cadence = 'daily'
    union all
    select greatest(monday, a.start_date), least(monday + 6, a.end_date)
    from generate_series(0, (a.end_date - (a.start_date - (extract(isodow from a.start_date)::integer - 1))) / 7) week_offset
    cross join lateral (
      select a.start_date - (extract(isodow from a.start_date)::integer - 1) + 7 * week_offset as monday
    ) week
    where a.cadence = 'weekly'
  ) span
  where a.id = p_aim_id;
$$;

-- Current period: the first one before the aim starts, the last one after it ends, else the one holding today (VN).
create function learning_private.aim_current_period(p_aim_id uuid)
returns table (period_index integer, period_start date, period_end date)
language sql stable set search_path = '' as $$
  select per.period_index, per.period_start, per.period_end
  from public.aims a
  cross join lateral learning_private.aim_periods(a.id) per
  where a.id = p_aim_id
    and per.period_start <= greatest((now() at time zone 'Asia/Ho_Chi_Minh')::date, a.start_date)
  order by per.period_start desc
  limit 1;
$$;

-- The public progress RPCs authorize the pair before using this shared calculation.
-- Same signature as before; now reports the current period (unchanged for cadence 'once').
create function learning_private.calculate_aim_progress(p_aim_id uuid, p_student_id uuid)
returns table (tests integer, listening integer, writing integer, speaking_mins numeric, percent numeric)
language sql stable set search_path = '' as $$
  select w.tests, w.listening, w.writing, w.speaking_mins, w.percent
  from learning_private.aim_current_period(p_aim_id) cp
  cross join lateral learning_private.calculate_window_progress(p_aim_id, p_student_id, cp.period_start, cp.period_end) w;
$$;

create function public.aim_progress(p_aim_id uuid, p_student_id uuid)
returns table (tests integer, listening integer, writing integer, speaking_mins numeric, percent numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  group_id_found uuid;
begin
  select a.group_id into group_id_found from public.aims a where a.id = p_aim_id;
  if not found or not exists (
    select 1 from public.memberships m join public.profiles p on p.id = m.student_id
    where m.group_id = group_id_found and m.status = 'active' and p.id = p_student_id and p.role = 'student'
  ) then
    raise insufficient_privilege;
  end if;
  if not learning_private.is_group_teacher(group_id_found)
    and not (p_student_id = auth.uid() and learning_private.is_group_student(group_id_found)) then
    raise insufficient_privilege;
  end if;

  return query select * from learning_private.calculate_aim_progress(p_aim_id, p_student_id);
end;
$$;

create function public.group_aim_progress(p_group_id uuid)
returns table (
  aim_id uuid, student_id uuid, tests integer, listening integer, writing integer, speaking_mins numeric, percent numeric,
  period_start date, period_end date, periods_done integer, periods_elapsed integer, periods_total integer, streak integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  is_teacher boolean := learning_private.is_group_teacher(p_group_id);
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if not is_teacher and not learning_private.is_group_student(p_group_id) then
    raise insufficient_privilege;
  end if;

  return query
  select a.id, m.student_id,
    cur.tests, cur.listening, cur.writing, cur.speaking_mins, cur.percent,
    cp.period_start, cp.period_end,
    hist.done_count, hist.elapsed_count, span.total_count,
    greatest(0, run.start_index - coalesce(hist.last_miss, -1))::integer
  from public.aims a
  join public.memberships m on m.group_id = a.group_id and m.status = 'active'
  join public.profiles p on p.id = m.student_id and p.role = 'student'
  cross join lateral learning_private.aim_current_period(a.id) cp
  cross join lateral learning_private.calculate_window_progress(a.id, m.student_id, cp.period_start, cp.period_end) cur
  cross join lateral (select count(*)::integer as total_count from learning_private.aim_periods(a.id)) span
  -- A running period that is not met yet does not break the streak.
  cross join lateral (
    select case when cur.percent >= 100 or today > a.end_date then cp.period_index else cp.period_index - 1 end as start_index
  ) run
  cross join lateral (
    select count(*)::integer as elapsed_count,
      (count(*) filter (where w.percent >= 100))::integer as done_count,
      max(per.period_index) filter (where w.percent < 100 and per.period_index <= run.start_index) as last_miss
    from learning_private.aim_periods(a.id) per
    cross join lateral learning_private.calculate_window_progress(a.id, m.student_id, per.period_start, per.period_end) w
    where per.period_start <= today
  ) hist
  where a.group_id = p_group_id and (is_teacher or m.student_id = caller_id)
  order by a.end_date desc, a.id, m.student_id;
end;
$$;

-- The student's own graded attempt, question by question (C-25 tutor tool). Never returns correct_answer or rubric.
-- Only after the due date, so classmates who have not submitted cannot learn answers through it.
create function public.my_test_review(p_attempt_id uuid)
returns table (
  question_id uuid, order_index integer, question_type text, prompt text, options jsonb, my_answer text, is_correct boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  attempt_test uuid;
  attempt_answers jsonb;
begin
  select a.test_id, a.answers into attempt_test, attempt_answers
  from public.test_attempts a join public.tests t on t.id = a.test_id
  where a.id = p_attempt_id and a.student_id = (select auth.uid()) and learning_private.is_group_student(t.group_id)
    and a.status = 'graded' and t.due_date is not null and t.due_date <= now()
    and not public.active_test_lock(); -- rule 12
  if not found then
    raise insufficient_privilege;
  end if;
  -- Same rules as submit_test (answer_share); essay/speaking stay null.
  return query
  select q.id, q.order_index, q.question_type, q.prompt, q.options, attempt_answers ->> q.id::text,
    learning_private.answer_share(q.question_type, q.options, q.correct_answer, attempt_answers ->> q.id::text) = 1
  from public.test_questions q
  where q.test_id = attempt_test
  order by q.order_index;
end;
$$;

-- Folded words with single spaces and "n't" written out; other punctuation is dropped, so markdown or "has + lived" hides nothing.
create function learning_private.answer_words(p_value text) returns text
language sql immutable strict set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(learning_private.fold_answer(p_value), 'n''t\M', ' not', 'g'), '[^[:alnum:]'']+', ' ', 'g'));
$$;

-- One yes/no per text: does it give away an accepted answer of a wrong question without options? The key never leaves the
-- database (AGENT_DESIGN §2; owner decision 2026-12-27). Server only: called by a student it would confirm guesses.
-- Null p_question_id checks every such question of the attempt. Not the student's own graded attempt: always yes.
create function public.reveals_answer(p_student_id uuid, p_attempt_id uuid, p_question_id uuid, p_texts text[]) returns boolean[]
language plpgsql stable security definer set search_path = '' as $$
declare
  keys text[];
begin
  if not exists (select 1 from public.test_attempts a where a.id = p_attempt_id and a.student_id = p_student_id and a.status = 'graded') then
    return array(select true from unnest(p_texts));
  end if;
  select coalesce(array_agg(distinct w.word), '{}') into keys
  from public.test_attempts a
  join public.test_questions q on q.test_id = a.test_id and (p_question_id is null or q.id = p_question_id)
  cross join lateral (
    -- Blanks already right are no secret.
    select k.value #>> '{}' as accepted from jsonb_array_elements(learning_private.blank_list(q.correct_answer)) with ordinality k(value, n)
    left join jsonb_array_elements(learning_private.blank_list(a.answers ->> q.id::text)) with ordinality b(value, n) on b.n = k.n
    where q.question_type = 'gap_fill' and not learning_private.accepts_answer(k.value #>> '{}', coalesce(b.value #>> '{}', ''))
    union all
    select q.correct_answer where q.question_type in ('short_answer', 'reading', 'listening') and jsonb_array_length(q.options) = 0
      and not learning_private.accepts_answer(q.correct_answer, coalesce(a.answers ->> q.id::text, ''))
  ) x
  cross join lateral regexp_split_to_table(x.accepted, E'[|\n]') part(value)
  cross join lateral (select learning_private.answer_words(part.value)) w(word)
  -- A word the question itself shows ("___ (work)") may be named.
  where a.id = p_attempt_id and w.word <> '' and position(' ' || w.word || ' ' in ' ' || learning_private.answer_words(q.prompt) || ' ') = 0;
  return array(
    select exists (
      select 1 from unnest(keys) k(word) where case
        when k.word ~ '[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f\uac00-\ud7a3]' then
          -- No spaces between words: two characters count anywhere, one only quoted or after a word that recommends it.
          case when char_length(k.word) >= 2 then position(k.word in s.said) > 0
            else s.raw ~ ('[「『“"''‘(（《]' || k.word || '[」』”"''’)）》]') or s.raw ~ ('(thêm|dùng|điền|chọn|trợ từ|用|填|选|選)\s*' || k.word) end
        when char_length(k.word) >= 3 then position(' ' || k.word || ' ' in ' ' || s.said || ' ') > 0
        -- "in", "a": ordinary words unless quoted or recommended.
        else s.raw ~ ('["“‘«'']' || k.word || '["”’»'']')
          or ' ' || s.said || ' ' ~ (' (dùng|chọn|điền|thêm|phải là|từ|từ là|hợp là|đúng là|use|choose|takes?|preposition|article) ' || k.word || ' ')
      end
    )
    from unnest(p_texts) with ordinality t(value, n)
    cross join lateral (select learning_private.fold_answer(t.value) as raw, learning_private.answer_words(t.value) as said) s
    order by t.n
  );
end;
$$;
revoke all on function learning_private.answer_words(text) from public, anon, authenticated, service_role;
revoke all on function public.reveals_answer(uuid, uuid, uuid, text[]) from public, anon, authenticated, service_role;
grant execute on function public.reveals_answer(uuid, uuid, uuid, text[]) to service_role;

-- Nearest chunks by cosine similarity (P1-01). security invoker: material_chunks RLS still decides what the caller sees;
-- material_visible is repeated so a service_role caller (no auth.uid()) gets nothing instead of every chunk (M6-03).
create function public.match_chunks(p_group_id uuid, p_embedding text, p_model text, p_limit integer default 8)
returns table (id uuid, material_id uuid, chunk_index integer, content text, page integer, start_ms integer, similarity double precision)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.material_id, c.chunk_index, c.content, c.page, c.start_ms,
    1 - (c.embedding operator(extensions.<=>) p_embedding::extensions.vector(768))
  from public.material_chunks c
  where c.group_id = p_group_id and c.embedding_model = p_model and c.embedding is not null
    and public.material_visible(c.material_id)
  order by c.embedding operator(extensions.<=>) p_embedding::extensions.vector(768)
  limit least(greatest(coalesce(p_limit, 8), 1), 20);
$$;

-- Stores one embedding per chunk (element i → chunk_index i). Server only, after save_material.
create function public.save_chunk_embeddings(p_material_id uuid, p_model text, p_embeddings text[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  updated integer;
begin
  update public.material_chunks c
  set embedding = p_embeddings[c.chunk_index]::extensions.vector(768), embedding_model = p_model
  where c.material_id = p_material_id and c.chunk_index <= coalesce(array_length(p_embeddings, 1), 0);
  get diagnostics updated = row_count;
  return updated;
end;
$$;

-- Starts (or resumes) the student's exam session. order_seed is server-made and below 2^53 so JSON keeps it exact.
-- M8-02: a session locked by the violation policy does not resume; the teacher unlocks it (M8-10).
-- SEC-01: the student is learning_private.exam_student (service role names them; others only for lockdown='off').
create function public.start_exam(p_test_id uuid, p_client_kind text, p_student_id uuid default null) returns public.exam_sessions
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := learning_private.exam_student(p_test_id, p_student_id);
  exam public.tests%rowtype;
  exam_session public.exam_sessions%rowtype;
  started timestamptz;
begin
  select * into exam from public.tests t where t.id = p_test_id;
  if not found or not exam.is_published or not learning_private.is_active_student(exam.group_id, caller_id) then
    raise insufficient_privilege;
  end if;
  if exists (select 1 from public.test_attempts a where a.test_id = p_test_id and a.student_id = caller_id) then
    raise unique_violation using message = 'Bài kiểm tra đã được nộp.';
  end if;

  -- M8-04 audit: one timer per student and test, so a test begun with the retired begin_test does not start again.
  if exists (select 1 from learning_private.test_starts s where s.test_id = p_test_id and s.student_id = caller_id) then
    raise exception 'Bài kiểm tra này đã được bắt đầu theo cách cũ. Hãy liên hệ giáo viên.';
  end if;

  select * into exam_session from public.exam_sessions s where s.test_id = p_test_id and s.student_id = caller_id;
  if not found then
    started := clock_timestamp();
    if started >= exam.due_date then
      raise exception 'Bài kiểm tra đã hết hạn.';
    end if;
    insert into public.exam_sessions (test_id, student_id, client_kind, order_seed, started_at, deadline)
    values (
      p_test_id, caller_id, p_client_kind, floor(random() * 9007199254740991)::bigint, started,
      -- Rule 12: without time limit or due date the session ends with its 3-hour AI lock (active_test_lock).
      coalesce(least(exam.due_date, started + make_interval(mins => exam.time_limit_mins)), started + interval '3 hours')
    )
    on conflict (test_id, student_id) do nothing;
    select * into exam_session from public.exam_sessions s where s.test_id = p_test_id and s.student_id = caller_id;
  end if;

  if exam_session.status = 'submitted' then
    raise unique_violation using message = 'Bài kiểm tra đã được nộp.';
  end if;
  if exam_session.status = 'locked' then
    raise exception 'Bài thi đã bị khóa do vi phạm quy chế. Hãy liên hệ giáo viên.';
  end if;
  if exam_session.status = 'expired' or clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;
  return exam_session;
end;
$$;

-- The student's questions for an active session, never correct_answer or rubric (AGENTS rule 3).
-- Order (mirrored by src/lib/exam/shuffle.ts): section order_index (no section first), then
-- md5(order_seed || ':' || question_id) in "C" order when shuffle_questions, else order_index.
-- Options, when shuffle_options: md5(order_seed || ':' || question_id || ':' || option_text) in "C" order.
create function public.exam_questions(p_session_id uuid, p_student_id uuid default null)
returns table (
  id uuid, section_id uuid, display_order integer, question_type text, prompt text, options jsonb, points numeric,
  section_title text, section_time_limit_mins integer, passage text, max_plays integer
)
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := learning_private.exam_student(
    (select s.test_id from public.exam_sessions s where s.id = p_session_id), p_student_id);
  exam_session public.exam_sessions%rowtype;
  exam public.tests%rowtype;
begin
  select * into exam_session from public.exam_sessions s where s.id = p_session_id and s.student_id = caller_id;
  if not found then
    raise insufficient_privilege;
  end if;
  select * into exam from public.tests t where t.id = exam_session.test_id;
  if not exam.is_published or not learning_private.is_active_student(exam.group_id, caller_id) then
    raise insufficient_privilege;
  end if;
  if exam_session.status <> 'active' then
    raise exception 'Phiên thi không còn mở.';
  end if;
  if clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;

  return query
  select q.id, q.section_id, (row_number() over w)::integer, q.question_type, q.prompt,
    case when exam.shuffle_options then (
      select coalesce(jsonb_agg(o.value order by
        md5(exam_session.order_seed::text || ':' || q.id::text || ':' || (o.value #>> '{}')) collate "C"), '[]'::jsonb)
      from jsonb_array_elements(q.options) o(value)
    ) else q.options end,
    q.points, s.title, s.time_limit_mins, s.passage, s.max_plays
  from public.test_questions q
  left join public.test_sections s on s.id = q.section_id
  where q.test_id = exam_session.test_id
  window w as (order by s.order_index nulls first,
    (case when exam.shuffle_questions then md5(exam_session.order_seed::text || ':' || q.id::text) end) collate "C",
    q.order_index)
  order by 3;
end;
$$;

-- Autosave: merges the answers changed on this page into the draft (another tab or device may have saved others) while the session is active and before its deadline.
create function public.save_exam_answers(p_session_id uuid, p_answers jsonb, p_student_id uuid default null,
  p_page uuid default null, p_seq integer default null) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := learning_private.exam_student(
    (select s.test_id from public.exam_sessions s where s.id = p_session_id), p_student_id);
  exam_session public.exam_sessions%rowtype;
  checked jsonb;
begin
  select * into exam_session from public.exam_sessions s
  where s.id = p_session_id and s.student_id = caller_id for update;
  if not found or not exists (
    select 1 from public.tests t where t.id = exam_session.test_id and learning_private.is_active_student(t.group_id, caller_id)
  ) then
    raise insufficient_privilege;
  end if;
  if exam_session.status <> 'active' then
    raise exception 'Phiên thi không còn mở.';
  end if;
  if clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;
  checked := learning_private.checked_answers(exam_session.test_id, p_answers);
  -- A save that a later one from the same page overtook only fills in answers still missing.
  if p_page = exam_session.draft_page and p_seq <= exam_session.draft_seq then
    update public.exam_sessions s set draft_answers = checked || s.draft_answers where s.id = p_session_id;
  else
    update public.exam_sessions s set draft_answers = s.draft_answers || checked, draft_page = p_page, draft_seq = p_seq
    where s.id = p_session_id;
  end if;
  return clock_timestamp();
end;
$$;

-- Counts one listening play for a section of the student's active session and returns plays used.
-- PT409 (HTTP 409) when no play is left; the route signs the audio URL only after this succeeds.
create function public.use_exam_audio_play(p_session_id uuid, p_section_id uuid, p_student_id uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := learning_private.exam_student(
    (select s.test_id from public.exam_sessions s where s.id = p_session_id), p_student_id);
  exam_session public.exam_sessions%rowtype;
  allowed integer;
  used integer;
begin
  select * into exam_session from public.exam_sessions s where s.id = p_session_id and s.student_id = caller_id;
  if not found or not exists (
    select 1 from public.tests t where t.id = exam_session.test_id and learning_private.is_active_student(t.group_id, caller_id)
  ) then
    raise insufficient_privilege;
  end if;
  select coalesce(s.max_plays, 1) into allowed from public.test_sections s
  where s.id = p_section_id and s.test_id = exam_session.test_id and s.audio_path is not null;
  if not found then
    raise insufficient_privilege;
  end if;
  if exam_session.status <> 'active' then
    raise exception 'Phiên thi không còn mở.';
  end if;
  if clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;
  -- One statement: two concurrent requests cannot both take the last play.
  insert into public.exam_audio_plays as p (session_id, section_id, plays_used) values (p_session_id, p_section_id, 1)
  on conflict (session_id, section_id) do update set plays_used = p.plays_used + 1 where p.plays_used < allowed
  returning p.plays_used into used;
  if used is null then
    raise sqlstate 'PT409' using message = 'Bạn đã dùng hết lượt nghe của phần này.';
  end if;
  return used;
end;
$$;

-- Records where the recording of a speaking question of the student's active session lives
-- (<group_id>/<session_id>/<question_id>.<ext>) and returns that path. With a transcript, it also becomes the question's
-- draft answer (merged, checked like save_exam_answers), so submit_test grades it with the other drafts.
create function public.save_exam_recording(
  p_session_id uuid, p_question_id uuid, p_ext text, p_transcript text default null, p_student_id uuid default null
)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := learning_private.exam_student(
    (select s.test_id from public.exam_sessions s where s.id = p_session_id), p_student_id);
  exam_session public.exam_sessions%rowtype;
  exam_group uuid;
  recording_path text;
begin
  select * into exam_session from public.exam_sessions s
  where s.id = p_session_id and s.student_id = caller_id for update;
  if found then
    select t.group_id into exam_group from public.tests t
    where t.id = exam_session.test_id and learning_private.is_active_student(t.group_id, caller_id);
  end if;
  if exam_group is null or p_ext is null or p_ext not in ('webm', 'ogg', 'm4a', 'mp3') or not exists (
    select 1 from public.test_questions q
    where q.id = p_question_id and q.test_id = exam_session.test_id and q.question_type = 'speaking'
  ) then
    raise insufficient_privilege;
  end if;
  if exam_session.status <> 'active' then
    raise exception 'Phiên thi không còn mở.';
  end if;
  if clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;
  -- Each upload costs one platform STT call: at most 3 recordings per speaking question per session.
  if p_transcript is null and exam_session.recording_uploads >= 3 * (
    select count(*) from public.test_questions q where q.test_id = exam_session.test_id and q.question_type = 'speaking'
  ) then
    raise sqlstate 'PT429' using message = 'Bạn đã ghi âm quá số lần cho phép trong bài này.';
  end if;
  recording_path := exam_group::text || '/' || p_session_id::text || '/' || p_question_id::text || '.' || p_ext;
  update public.exam_sessions s set
    recording_uploads = s.recording_uploads + case when p_transcript is null then 1 else 0 end,
    recordings = s.recordings || jsonb_build_object(p_question_id::text, recording_path),
    draft_answers = case when p_transcript is null then s.draft_answers else s.draft_answers
      || learning_private.checked_answers(exam_session.test_id, jsonb_build_object(p_question_id::text, p_transcript)) end
  where s.id = p_session_id;
  return recording_path;
end;
$$;

-- Storage refused the file after save_exam_recording counted it: the try is given back.
create or replace function public.refund_exam_recording(p_session_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.exam_sessions set recording_uploads = recording_uploads - 1
  where id = p_session_id and recording_uploads > 0;
$$;
revoke all on function public.refund_exam_recording(uuid) from public, anon, authenticated, service_role;
grant execute on function public.refund_exam_recording(uuid) to service_role;

-- M8-04 + M8-02: stores one telemetry batch (≤ 50 events) of the student's active proctored session, adds the
-- server-observed signals, then applies tests.violation_policy in the same transaction. Service role only: the route
-- checked the student and the current consent and took IP/user agent from the request, so a client cannot spoof them.
-- Violations = stored client events other than heartbeat; server signals feed the risk score (M8-05), not the policy.
-- Room per session, so nobody can fill the shared database: 100 heartbeats plus 4 per minute since the start (the page
-- sends 2), and 2000 violations. Events past it are dropped, not refused; the report then shows them as missing.
-- action: 'none' | 'warn' | 'locked' (now or earlier) | 'submitted' (by this batch; a submitted session refuses more).
create function public.record_exam_events(p_student_id uuid, p_session_id uuid, p_events jsonb, p_ip text, p_user_agent text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  exam_session public.exam_sessions%rowtype;
  exam public.tests%rowtype;
  client_ip inet := p_ip::inet;
  overlap_seq integer;
  top_seq integer;
  added integer;
  total integer;
  outcome text := 'none';
  heartbeat_room integer;
begin
  -- Row lock: batches of one session apply one after another, so counts and the policy see every earlier batch.
  select * into exam_session from public.exam_sessions s
  where s.id = p_session_id and s.student_id = p_student_id for update;
  select * into exam from public.tests t where t.id = exam_session.test_id;
  if exam_session.id is null or not exists (
    select 1 from public.memberships m
    where m.group_id = exam.group_id and m.student_id = p_student_id and m.status = 'active'
  ) then
    raise insufficient_privilege;
  end if;
  if exam.lockdown = 'off' then
    raise exception 'Bài thi này không có giám sát.';
  end if;
  -- A late batch or another tab still learns that the session is locked.
  if exam_session.status = 'locked' then
    return jsonb_build_object('violations', exam_session.violations, 'max', exam.max_violations, 'action', 'locked');
  end if;
  if exam_session.status <> 'active' then
    raise exception 'Phiên thi không còn mở.';
  end if;
  if clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;
  if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) not between 1 and 50 then
    raise exception 'Dữ liệu giám sát không hợp lệ.';
  end if;

  -- PARALLEL_SESSION: a stored seq comes again with another type or time. A retry resends identical events, but a
  -- second tab or device numbers from the same last_seq, so its events collide with the first one's.
  select min(e.seq) into overlap_seq
  from jsonb_to_recordset(p_events) as e(seq integer, type text, client_at timestamptz)
  join public.exam_events x on x.session_id = p_session_id and x.seq = e.seq
  where x.type <> e.type or x.client_at is distinct from e.client_at;

  select 100 + 4 * ceil(extract(epoch from clock_timestamp() - exam_session.started_at) / 60)::integer - count(*) into heartbeat_room
  from public.exam_events x where x.session_id = p_session_id and x.type = 'heartbeat';

  -- A retried batch resends the same seq numbers: each is stored once. No user agent here: the session keeps the first
  -- one and device_change another one.
  with stored as (
    insert into public.exam_events (session_id, seq, type, client_at, ip, meta)
    select p_session_id, e.seq, e.type, e.client_at, client_ip, case when e.type = 'heartbeat' then '{}' else coalesce(e.meta, '{}') end
    from (
      select b.*, row_number() over (partition by b.type = 'heartbeat' order by b.seq) as n
      from jsonb_to_recordset(p_events) as b(seq integer, type text, client_at timestamptz, meta jsonb)
    ) e
    where e.n <= case when e.type = 'heartbeat' then heartbeat_room else 2000 - exam_session.violations end
    on conflict (session_id, seq) do nothing
    returning seq, type
  )
  select max(seq), count(*) filter (where type <> 'heartbeat') into top_seq, added from stored;

  -- Server signals (PLATFORM_DESIGN §3.3), compared with the first IP/user agent the session reported.
  -- IP: another /24 (IPv4) or /64 (IPv6) network; a different family is never contained, so it counts too.
  if client_ip is not null and exam_session.ip is not null
    and not (client_ip <<= set_masklen(exam_session.ip, case family(exam_session.ip) when 4 then 24 else 64 end)) then
    insert into public.exam_events (session_id, seq, type, ip, user_agent, meta)
    values (p_session_id, -1, 'ip_change', client_ip, p_user_agent, jsonb_build_object('first_ip', host(exam_session.ip)))
    on conflict (session_id, seq) do nothing;
  end if;
  if p_user_agent is not null and exam_session.user_agent is not null and p_user_agent <> exam_session.user_agent then
    insert into public.exam_events (session_id, seq, type, ip, user_agent)
    values (p_session_id, -2, 'device_change', client_ip, p_user_agent)
    on conflict (session_id, seq) do nothing;
  end if;
  if overlap_seq is not null then
    insert into public.exam_events (session_id, seq, type, ip, user_agent, meta)
    values (p_session_id, -3, 'parallel_session', client_ip, p_user_agent, jsonb_build_object('seq', overlap_seq))
    on conflict (session_id, seq) do nothing;
  end if;

  update public.exam_sessions s set
    last_seq = greatest(s.last_seq, coalesce(top_seq, 0)),
    last_heartbeat_at = clock_timestamp(),
    violations = s.violations + added,
    ip = coalesce(s.ip, client_ip),
    user_agent = coalesce(s.user_agent, p_user_agent)
  where s.id = p_session_id
  returning s.violations into total;

  if added > 0 and exam.violation_policy <> 'log' then
    outcome := 'warn';
    if total >= exam.max_violations and exam.violation_policy = 'lock' then
      update public.exam_sessions s set status = 'locked' where s.id = p_session_id;
      outcome := 'locked';
    elsif total >= exam.max_violations and exam.violation_policy = 'submit' then
      -- Same grading as a normal submit: the autosaved drafts are graded.
      perform learning_private.submit_attempt(exam.id, p_student_id, '{}');
      outcome := 'submitted';
    end if;
  end if;
  return jsonb_build_object('violations', total, 'max', exam.max_violations, 'action', outcome);
end;
$$;

-- M8-10: the group's teacher reopens an exam locked by the violation policy. The time spent locked is given back, up to
-- the due date; with no time left the autosaved answers are graded instead. The violation count stays, so one more
-- violation locks the exam again.
create function public.resume_exam(p_session_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  exam_session public.exam_sessions%rowtype;
  exam public.tests%rowtype;
  locked_since timestamptz;
  new_deadline timestamptz;
begin
  select * into exam_session from public.exam_sessions s where s.id = p_session_id for update;
  select * into exam from public.tests t where t.id = exam_session.test_id;
  if exam_session.id is null or not learning_private.is_group_teacher(exam.group_id) then
    raise insufficient_privilege;
  end if;
  if exam_session.status <> 'locked' then
    raise exception 'Phiên thi này không bị khóa.';
  end if;
  -- A locked session stores no more events, so its last event is the moment it was locked.
  select coalesce(max(e.server_at), clock_timestamp()) into locked_since
  from public.exam_events e where e.session_id = p_session_id;
  new_deadline := least(exam.due_date, exam_session.deadline + (clock_timestamp() - locked_since));
  update public.exam_sessions s
  set status = 'active', deadline = new_deadline, unlocked_at = clock_timestamp(), unlocks = s.unlocks || clock_timestamp(), unlocked_by = (select auth.uid())
  where s.id = p_session_id;
  if new_deadline <= clock_timestamp() then
    perform learning_private.submit_attempt(exam.id, exam_session.student_id, '{}');
    return 'submitted';
  end if;
  return 'active';
end;
$$;

-- M8-14: daily retention (PLATFORM_DESIGN §2.5), run by /api/cron/retention with the service role.
-- Finalizes exams left open past their deadline from the answers autosaved in time (submit_attempt grades only those),
-- deletes telemetry older than 180 days and Mewmew chats older than 30 days, and lists exam recordings older than a year for the route to remove from
-- Storage (objects must go through the Storage API, not a row delete). Locked sessions wait for the teacher (M8-10).
create function public.run_retention() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  open_session record;
  finalized integer := 0;
  events_deleted integer;
  mewmew_deleted integer;
  old_recordings text[];
begin
  for open_session in
    select s.id, s.test_id, s.student_id from public.exam_sessions s
    where s.status = 'active' and s.deadline < now() - interval '5 minutes'
    order by s.deadline limit 500
  loop
    begin
      perform learning_private.submit_attempt(open_session.test_id, open_session.student_id, '{}'::jsonb);
      finalized := finalized + 1;
    exception when others then
      -- Not gradable (e.g. already has an attempt): close it so the sweep does not retry it every day.
      update public.exam_sessions s set status = 'expired' where s.id = open_session.id and s.status = 'active';
    end;
  end loop;
  delete from public.exam_events e where e.server_at < now() - interval '180 days'; -- destructive: ok (retention policy §2.5; runtime only, running the migration deletes nothing)
  get diagnostics events_deleted = row_count;
  delete from public.mewmew_messages m where m.created_at < now() - interval '30 days'; -- destructive: ok (M9-02a, approved by the owner 2026-12-19; runtime only)
  get diagnostics mewmew_deleted = row_count;
  select coalesce(array_agg(o.name), '{}') into old_recordings from (
    select o.name from storage.objects o
    where o.bucket_id = 'exam-recordings' and o.created_at < now() - interval '1 year'
    order by o.created_at limit 1000
  ) o;
  return jsonb_build_object('finalized', finalized, 'events_deleted', events_deleted, 'mewmew_deleted', mewmew_deleted,
    'old_recordings', to_jsonb(old_recordings));
end;
$$;

revoke all on function public.run_retention() from public, anon, authenticated, service_role;
grant execute on function public.run_retention() to service_role;

-- Atomic daily AI-call counters (C-14). Day = Asia/Ho_Chi_Minh date; shared by every server instance.
-- bump_llm_usage: false once the group used p_cap calls today on p_source, or (when set) once all groups of
-- the same teacher used p_owner_cap, or all groups together used p_global_cap calls today on p_source.
create or replace function public.bump_llm_usage(
  p_group_id uuid, p_source text, p_cap integer, p_owner_cap integer default null, p_global_cap integer default null
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  owner_id uuid;
  owner_used bigint;
  bumped integer;
begin
  if p_cap is null or p_cap < 1 then return false; end if;
  if p_global_cap is not null then
    -- Platform-wide budget (stops farming through many teacher accounts); one lock per source.
    perform pg_advisory_xact_lock(hashtextextended('llm_usage:' || p_source, 0));
    if (select coalesce(sum(u.calls), 0) from public.llm_usage u where u.day = today and u.source = p_source) >= p_global_cap then
      return false;
    end if;
  end if;
  if p_owner_cap is not null then
    select g.teacher_id into owner_id from public.groups g where g.id = p_group_id;
    -- Serializes one teacher's groups so parallel requests cannot overshoot the owner budget.
    perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 0));
    select coalesce(sum(u.calls), 0) into owner_used
    from public.llm_usage u join public.groups g on g.id = u.group_id
    where g.teacher_id = owner_id and u.source = p_source and u.day = today;
    if owner_used >= p_owner_cap then return false; end if;
  end if;
  insert into public.llm_usage as u (group_id, day, source, calls)
  values (p_group_id, today, p_source, 1)
  on conflict (group_id, day, source) do update set calls = u.calls + 1 where u.calls < p_cap
  returning u.calls into bumped;
  return bumped is not null;
end;
$$;

-- Per-student share of a group's AI calls, so one student cannot use up the class budget.
create or replace function public.bump_student_llm_usage(p_group_id uuid, p_student_id uuid, p_cap integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  bumped integer;
begin
  if p_cap is null or p_cap < 1 then return false; end if;
  insert into public.llm_student_usage as u (group_id, student_id, day, calls)
  values (p_group_id, p_student_id, (now() at time zone 'Asia/Ho_Chi_Minh')::date, 1)
  on conflict (group_id, student_id, day) do update set calls = u.calls + 1 where u.calls < p_cap
  returning u.calls into bumped;
  return bumped is not null;
end;
$$;

create or replace function public.add_llm_tokens(p_group_id uuid, p_source text, p_prompt bigint, p_completion bigint)
returns void language sql security definer set search_path = '' as $$
  update public.llm_usage
  set prompt_tokens = prompt_tokens + greatest(coalesce(p_prompt, 0), 0),
      completion_tokens = completion_tokens + greatest(coalesce(p_completion, 0), 0)
  where group_id = p_group_id and source = p_source and day = (now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;

create or replace function public.add_stt_usage(p_group_id uuid, p_seconds integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  secs integer := greatest(coalesce(p_seconds, 0), 0);
begin
  insert into public.llm_usage as u (group_id, day, source, calls, stt_calls, stt_seconds)
  values (p_group_id, today, 'trial', 0, 1, secs)
  on conflict (group_id, day, source) do update
    set stt_calls = u.stt_calls + 1,
        stt_seconds = u.stt_seconds + secs;
end;
$$;

create or replace function public.bump_self_learn_llm_usage(
  p_student_id uuid, p_student_cap integer, p_global_cap integer
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  bumped integer;
begin
  if p_student_cap is null or p_student_cap < 1 or p_global_cap is null or p_global_cap < 1 then
    return false;
  end if;
  -- Dedicated advisory lock so self-learning never contends with classroom llm_usage.
  perform pg_advisory_xact_lock(hashtextextended('llm_self_usage:global', 0));
  if (select coalesce(sum(u.calls), 0) from public.llm_self_usage u where u.day = today) >= p_global_cap then
    return false;
  end if;
  insert into public.llm_self_usage as u (student_id, day, calls)
  values (p_student_id, today, 1)
  on conflict (student_id, day) do update set calls = u.calls + 1 where u.calls < p_student_cap
  returning u.calls into bumped;
  return bumped is not null;
end;
$$;

create or replace function public.add_self_llm_tokens(p_student_id uuid, p_prompt bigint, p_completion bigint)
returns void language sql security definer set search_path = '' as $$
  update public.llm_self_usage
  set prompt_tokens = prompt_tokens + greatest(coalesce(p_prompt, 0), 0),
      completion_tokens = completion_tokens + greatest(coalesce(p_completion, 0), 0)
  where student_id = p_student_id and day = (now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;

-- S2-01: dashboard of the calling student: one row per active class with deadline and "new" counts (rule 6: plain SQL).
-- security definer only to read the teacher's name; every row is scoped to auth.uid()'s active memberships and repeats
-- the read rules of tests (published), test_attempts (own), materials (material_visible) and escalations (own).
-- shortcut: tests have no published_at, so "new" uses created_at.
create function public.student_class_overview()
returns table (
  group_id uuid, name text, language text, teacher_name text,
  due_soon_count integer, missing_count integer, new_tests_count integer, new_materials_count integer,
  next_deadline_at timestamptz, next_deadline_title text, next_deadline_kind text, unread_escalations_count integer
)
language sql stable security definer set search_path = '' as $$
  with my_groups as (
    select g.id, g.name, g.language, g.teacher_id
    from public.memberships m
    join public.groups g on g.id = m.group_id
    join public.profiles p on p.id = m.student_id
    where m.student_id = (select auth.uid()) and m.status = 'active' and p.role = 'student'
  ),
  open_tests as (
    select t.group_id, t.title, t.due_date, t.created_at
    from public.tests t join my_groups mg on mg.id = t.group_id
    where t.is_published
      and not exists (select 1 from public.test_attempts a where a.test_id = t.id and a.student_id = (select auth.uid()))
  ),
  open_aims as (
    select a.group_id, a.title, ((cp.period_end + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh') as deadline
    from (
      select a.id, a.group_id, a.title
      from public.aims a join my_groups mg on mg.id = a.group_id
      where (now() at time zone 'Asia/Ho_Chi_Minh')::date between a.start_date and a.end_date
    ) a
    cross join lateral learning_private.aim_current_period(a.id) cp
    cross join lateral learning_private.calculate_window_progress(a.id, (select auth.uid()), cp.period_start, cp.period_end) pr
    where ((cp.period_end + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh') > now()
      and coalesce(pr.percent, 0) < 100
  ),
  deadlines as (
    select ot.group_id, ot.due_date as at, ot.title, 'test'::text as kind from open_tests ot where ot.due_date > now()
    union all
    select oa.group_id, oa.deadline, oa.title, 'aim'::text from open_aims oa
  )
  select mg.id, mg.name, mg.language, tp.full_name,
    ((select count(*) from open_tests ot where ot.group_id = mg.id
        and ot.due_date > now() and ot.due_date <= now() + interval '48 hours')
      + (select count(*) from open_aims oa where oa.group_id = mg.id and oa.deadline <= now() + interval '48 hours'))::integer,
    (select count(*) from open_tests ot where ot.group_id = mg.id and ot.due_date <= now())::integer,
    (select count(*) from open_tests ot where ot.group_id = mg.id
        and ot.created_at > now() - interval '7 days' and (ot.due_date is null or ot.due_date > now()))::integer,
    (select count(*) from public.materials mt where mt.group_id = mg.id
        and coalesce(mt.release_at, mt.created_at) > now() - interval '7 days'
        and public.material_visible(mt.id)
        and not exists (select 1 from public.material_completions c where c.material_id = mt.id and c.student_id = (select auth.uid())))::integer,
    nd.at, nd.title, nd.kind,
    (select count(*) from public.escalations e where e.group_id = mg.id and e.student_id = (select auth.uid())
        and e.status = 'answered' and e.answered_at > now() - interval '7 days')::integer
  from my_groups mg
  left join public.profiles tp on tp.id = mg.teacher_id
  left join lateral (select d.at, d.title, d.kind from deadlines d where d.group_id = mg.id order by d.at limit 1) nd on true
  order by mg.name;
$$;

-- Explicit grants keep protected writes behind their authorized RPCs or server client.
revoke all on table
  public.profiles, public.groups, public.memberships, public.aims, public.materials, public.material_chunks,
  public.tests, public.test_questions, public.test_attempts, public.escalations, public.practice_sessions,
  public.activity_events, public.skill_mastery, public.weekly_reflections,
  public.teacher_llm_settings, public.llm_usage, public.llm_student_usage, public.tutor_messages, public.mewmew_messages,
  learning_private.test_starts, learning_private.practice_starts
from public, anon, authenticated, service_role;

grant select on table
  public.profiles, public.groups, public.memberships, public.aims, public.materials, public.material_chunks,
  public.tests, public.test_questions, public.test_attempts, public.escalations, public.practice_sessions,
  public.activity_events, public.skill_mastery, public.weekly_reflections
to authenticated;
-- No id: a teacher could take the id of a deleted class and with it the files and recordings still kept under it.
grant insert (teacher_id, name, language, join_code) on public.groups to authenticated;
grant update (join_mode, invite_expires_at, locked, join_code) on public.groups to authenticated;
grant insert (id, group_id, title, description, start_date, end_date,
  target_tests, target_min_score, target_listening, target_writing, target_speaking_mins, cadence) on public.aims to authenticated;
grant update (is_published) on public.tests to authenticated;
-- The server saves a student's own names; nobody can edit a role.
grant select (id), update (full_name, nickname) on public.profiles to service_role;
-- The server moves the due date of an expired draft.
grant select (id, group_id), update (is_published, due_date) on public.tests to service_role;
grant insert (group_id, student_id, question, ai_context) on public.escalations to authenticated;
grant update (teacher_reply, status, answered_at) on public.escalations to authenticated;
grant insert (group_id, student_id, week_start, plan_goals, strengths, weaknesses, next_week_action),
  update (group_id, student_id, week_start, plan_goals, strengths, weaknesses, next_week_action)
on public.weekly_reflections to authenticated;
grant insert on public.practice_sessions, public.activity_events to service_role;
grant select (id) on public.practice_sessions to service_role;
grant select, insert, update on public.skill_mastery to service_role;
grant select, delete on public.memberships, public.materials, public.material_chunks to service_role;
grant update (status, joined_at) on public.memberships to service_role;
grant update (release_at, prerequisite_id) on public.materials to service_role;
grant select on public.llm_usage to authenticated;
grant select, insert, update, delete on public.teacher_llm_settings to service_role;
grant select on public.tutor_messages, public.mewmew_messages to authenticated;
revoke all on function public.save_chunk_embeddings(uuid, text, text[]) from public, anon, authenticated, service_role;
grant execute on function public.save_chunk_embeddings(uuid, text, text[]) to service_role;
grant select, insert, delete on public.tutor_messages, public.mewmew_messages to service_role;
revoke all on public.lesson_hints from public, anon, authenticated, service_role;
grant select, delete, insert (group_id, author_id, material_id, question_id, body) on public.lesson_hints to authenticated;
revoke all on table public.student_memory from public, anon, authenticated, service_role;
grant select on public.student_memory to authenticated;
grant select, insert, update on public.student_memory to service_role;
alter table public.practice_sets enable row level security;
revoke all on public.practice_sets from public, anon, authenticated, service_role;
grant select (id, group_id, material_id, kind, status, items, updated_at) on public.practice_sets to authenticated;
grant select, insert, update, delete on public.practice_sets to service_role;
revoke all on public.material_completions from public, anon, authenticated, service_role;
grant select on public.material_completions to authenticated;
grant select, insert on public.material_completions to service_role;
revoke all on public.study_plan_items from public, anon, authenticated, service_role;
grant select on public.study_plan_items to authenticated;
grant select, insert, delete on public.study_plan_items to service_role;
revoke all on public.consents from public, anon, authenticated, service_role;
grant select on public.consents to authenticated, service_role;
revoke all on public.test_seb_keys from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.test_seb_keys to service_role;
revoke all on public.writing_baselines from public, anon, authenticated, service_role;
grant select, insert, delete on public.writing_baselines to service_role;
revoke all on public.voice_baselines from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.voice_baselines to service_role;
revoke all on function public.material_visible(uuid) from public, anon, authenticated, service_role;
grant execute on function public.material_visible(uuid) to authenticated;
revoke all on public.student_annotations, public.knowledge_concepts, public.concept_links from public, anon, authenticated, service_role;
grant select on public.student_annotations, public.knowledge_concepts, public.concept_links to authenticated;
grant select, insert, update, delete on public.student_annotations, public.knowledge_concepts, public.concept_links to service_role;
revoke all on function public.student_class_overview() from public, anon, authenticated, service_role;
grant execute on function public.student_class_overview() to authenticated;

revoke all on all functions in schema learning_private from public, anon, authenticated, service_role, supabase_auth_admin;
grant usage on schema learning_private to authenticated, service_role, supabase_auth_admin;
grant execute on function learning_private.is_group_teacher(uuid), learning_private.is_group_student(uuid),
  learning_private.is_teacher_of_student(uuid), learning_private.review_open(uuid),
  learning_private.question_review_open(uuid, uuid) to authenticated;
grant execute on function learning_private.create_profile() to supabase_auth_admin;
grant execute on function learning_private.log_practice_completion() to service_role;

revoke all on function
  public.join_group(text), public.preview_group_invite(text),
  public.save_material(uuid, text, text, text, text[], jsonb, text, integer),
  public.create_test_with_questions(uuid, text, text, timestamptz, integer, boolean, jsonb, jsonb, jsonb),
  public.begin_test(uuid), public.list_test_questions(uuid),
  public.grade_attempt(uuid, numeric), public.begin_practice(uuid, uuid),
  public.aim_progress(uuid, uuid), public.group_aim_progress(uuid), public.my_test_review(uuid), public.my_materials(uuid), public.record_consent(text, boolean, text),
  public.match_chunks(uuid, text, text, integer), public.active_test_lock()
from public, anon, authenticated, service_role;
grant execute on function
  public.join_group(text), public.preview_group_invite(text),
  public.save_material(uuid, text, text, text, text[], jsonb, text, integer),
  public.create_test_with_questions(uuid, text, text, timestamptz, integer, boolean, jsonb, jsonb, jsonb),
  public.begin_test(uuid), public.list_test_questions(uuid),
  public.grade_attempt(uuid, numeric), public.begin_practice(uuid, uuid),
  public.aim_progress(uuid, uuid), public.group_aim_progress(uuid), public.my_test_review(uuid), public.my_materials(uuid), public.record_consent(text, boolean, text),
  public.match_chunks(uuid, text, text, integer), public.active_test_lock()
to authenticated;

alter table public.llm_self_usage enable row level security;
revoke all on table public.llm_self_usage from public, anon, authenticated, service_role;

revoke all on function public.bump_llm_usage(uuid, text, integer, integer, integer),
  public.bump_student_llm_usage(uuid, uuid, integer), public.add_llm_tokens(uuid, text, bigint, bigint),
  public.add_stt_usage(uuid, integer), public.bump_self_learn_llm_usage(uuid, integer, integer),
  public.add_self_llm_tokens(uuid, bigint, bigint)
from public, anon, authenticated, service_role;
grant execute on function public.bump_llm_usage(uuid, text, integer, integer, integer),
  public.bump_student_llm_usage(uuid, uuid, integer), public.add_llm_tokens(uuid, text, bigint, bigint),
  public.add_stt_usage(uuid, integer), public.bump_self_learn_llm_usage(uuid, integer, integer),
  public.add_self_llm_tokens(uuid, bigint, bigint)
to service_role;

-- Gives today's call back when no AI answered. Only the student's own counter: the group and platform budgets keep it.
create or replace function public.refund_student_llm_usage(p_group_id uuid, p_student_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.llm_student_usage set calls = calls - 1
  where group_id = p_group_id and student_id = p_student_id and calls > 0
    and day = (now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;
create or replace function public.refund_self_learn_llm_usage(p_student_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.llm_self_usage set calls = calls - 1
  where student_id = p_student_id and calls > 0 and day = (now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;
revoke all on function public.refund_student_llm_usage(uuid, uuid), public.refund_self_learn_llm_usage(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.refund_student_llm_usage(uuid, uuid), public.refund_self_learn_llm_usage(uuid) to service_role;

alter table learning_private.stt_uploads enable row level security;
revoke all on table learning_private.stt_uploads from public, anon, authenticated, service_role;
-- Counts one speech-to-text upload; false once the teacher, or all teachers together, used the day's budget.
create or replace function public.bump_stt_upload(p_teacher_id uuid, p_cap integer, p_global_cap integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  bumped integer;
begin
  if p_cap is null or p_cap < 1 then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('stt_uploads', 0));
  if (select coalesce(sum(u.calls), 0) from learning_private.stt_uploads u where u.day = today) >= p_global_cap then
    return false;
  end if;
  insert into learning_private.stt_uploads as u (teacher_id, day, calls) values (p_teacher_id, today, 1)
  on conflict (teacher_id, day) do update set calls = u.calls + 1 where u.calls < p_cap
  returning u.calls into bumped;
  return bumped is not null;
end;
$$;
revoke all on function public.bump_stt_upload(uuid, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.bump_stt_upload(uuid, integer, integer) to service_role;

create policy profiles_read on public.profiles for select to authenticated
using (id = (select auth.uid()) or learning_private.is_teacher_of_student(id));

create policy groups_read on public.groups for select to authenticated
using (
  (teacher_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = teacher_id and p.role = 'teacher'))
  or learning_private.is_group_student(id)
);
create policy groups_create on public.groups for insert to authenticated
with check (
  teacher_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = teacher_id and p.role = 'teacher')
);
create policy groups_settings on public.groups for update to authenticated
using (learning_private.is_group_teacher(id))
with check (learning_private.is_group_teacher(id));

create policy memberships_read on public.memberships for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (student_id = (select auth.uid()) and learning_private.is_group_student(group_id))
);

-- teacher_llm_settings has no policy on purpose: RLS denies every role except the server.
create policy llm_usage_read on public.llm_usage for select to authenticated
using (learning_private.is_group_teacher(group_id));

create policy tutor_messages_own on public.tutor_messages for select to authenticated
using (student_id = (select auth.uid()) and learning_private.is_group_student(group_id) and not (select public.active_test_lock()));

create policy mewmew_messages_own on public.mewmew_messages for select to authenticated
using (student_id = (select auth.uid()) and learning_private.is_group_student(group_id) and not (select public.active_test_lock()));

create policy student_memory_own on public.student_memory for select to authenticated
using (student_id = (select auth.uid()) and learning_private.is_group_student(group_id) and not (select public.active_test_lock()));

create policy lesson_hints_read on public.lesson_hints for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (learning_private.is_group_student(group_id) and not (select public.active_test_lock())
    and (material_id is null or public.material_visible(material_id))
    and (question_id is null or learning_private.review_open(question_id)))
);

create policy lesson_hints_create on public.lesson_hints for insert to authenticated
with check (
  learning_private.is_group_teacher(group_id) and author_id = (select auth.uid())
  and (question_id is null or exists (
    select 1 from public.test_questions q join public.tests t on t.id = q.test_id
    where q.id = question_id and t.group_id = lesson_hints.group_id
  ))
);

create policy lesson_hints_remove on public.lesson_hints for delete to authenticated
using (learning_private.is_group_teacher(group_id));

create policy practice_sets_read on public.practice_sets for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (status = 'published' and public.material_visible(material_id))
);

-- S2-01: only the student's own rows of released material, never during an exam. Teachers read none (heatmap goes via an RPC).
create policy student_annotations_own on public.student_annotations for select to authenticated
using (
  student_id = (select auth.uid()) and learning_private.is_group_student(group_id)
  and not (select public.active_test_lock()) and public.material_visible(material_id)
);

create policy knowledge_concepts_read on public.knowledge_concepts for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (learning_private.is_group_student(group_id) and not (select public.active_test_lock()))
);

-- A student sees an edge only when they can see its target (the subqueries run under the target table's RLS).
-- Teachers see every edge of their class except those to students' annotations.
create policy concept_links_read on public.concept_links for select to authenticated
using (
  (learning_private.is_group_teacher(group_id) and target_kind <> 'annotation')
  or (learning_private.is_group_student(group_id) and not (select public.active_test_lock()) and (
    (target_kind = 'chunk' and exists (
      select 1 from public.material_chunks c where c.id = concept_links.target_id and c.group_id = concept_links.group_id))
    or (target_kind = 'hint' and exists (
      select 1 from public.lesson_hints h where h.id = concept_links.target_id and h.group_id = concept_links.group_id))
    or (target_kind = 'question' and learning_private.question_review_open(target_id, concept_links.group_id))
    or (target_kind = 'annotation' and exists (
      select 1 from public.student_annotations a where a.id = concept_links.target_id and a.group_id = concept_links.group_id))
  ))
);

create policy aims_read on public.aims for select to authenticated
using (learning_private.is_group_teacher(group_id) or learning_private.is_group_student(group_id));
create policy aims_create on public.aims for insert to authenticated
with check (learning_private.is_group_teacher(group_id));

create policy materials_read on public.materials for select to authenticated
using (public.material_visible(id));
-- Candidate passages for the tutor's word search, best first: each word or substring found counts more the rarer it is in
-- the class's materials, so a long book cannot crowd out the one passage that matters. p_words match whole words,
-- p_parts substrings (scripts without spaces), p_folded word beginnings without Vietnamese accents. retriever.ts ranks them again.
create or replace function public.search_chunks(
  p_group_id uuid, p_words text[], p_parts text[], p_folded text[] default '{}', p_limit integer default 60
)
returns table (id uuid, material_id uuid, chunk_index integer, content text, page integer, start_ms integer)
-- security definer: mats asks material_visible (the RLS rule) once per material; RLS would ask it again for every passage, 5 s for a big class.
language sql stable security definer set search_path = '' as $$
  with mats as materialized (
    select m.id from public.materials m where m.group_id = p_group_id and public.material_visible(m.id)
  ), chunk as materialized (
    select c.id, c.fts, lower(c.content) as body, case when cardinality(p_folded) > 0 then
      to_tsvector('pg_catalog.simple', regexp_replace(translate(normalize(lower(c.content), NFD), 'đ', 'd'), U&'[\0300-\036F]', '', 'g')) end as plain
    from public.material_chunks c
    where c.group_id = p_group_id and c.material_id in (select mats.id from mats)
  ), hit as (
    select chunk.id, 'w' || t.term as term from chunk cross join unnest(p_words[1:20]) t(term)
      where chunk.fts @@ plainto_tsquery('pg_catalog.simple', t.term)
    union all
    select chunk.id, 'p' || t.term from chunk cross join unnest(p_parts[1:20]) t(term) where strpos(chunk.body, t.term) > 0
    union all
    select chunk.id, 'f' || t.term from chunk cross join unnest(p_folded[1:20]) t(term)
      -- By their first letters, so that "tenses" finds "tense"; retriever.ts drops what is too far off.
      where chunk.plain @@ to_tsquery('pg_catalog.simple', quote_literal(case when char_length(t.term) < 4 then t.term
        else left(t.term, greatest(4, char_length(t.term) - 3)) end) || case when char_length(t.term) < 4 then '' else ':*' end)
  ), weight as (
    select hit.term, ln(1 + (select count(*) from chunk)::numeric / count(*)) as value from hit group by hit.term
  ), best as (
    select hit.id, sum(weight.value) as score from hit join weight using (term) group by hit.id
  )
  select c.id, c.material_id, c.chunk_index, c.content, c.page, c.start_ms
  from best join public.material_chunks c on c.id = best.id
  order by best.score desc, c.material_id, c.chunk_index
  limit least(greatest(coalesce(p_limit, 60), 1), 100);
$$;
revoke all on function public.search_chunks(uuid, text[], text[], text[], integer) from public, anon, authenticated, service_role;
grant execute on function public.search_chunks(uuid, text[], text[], text[], integer) to authenticated;

create policy material_chunks_read on public.material_chunks for select to authenticated
using (public.material_visible(material_id));
create policy material_completions_read on public.material_completions for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (student_id = (select auth.uid()) and learning_private.is_group_student(group_id))
);

create policy tests_read on public.tests for select to authenticated
using (learning_private.is_group_teacher(group_id) or (is_published and learning_private.is_group_student(group_id)));
create policy tests_publish on public.tests for update to authenticated
using (learning_private.is_group_teacher(group_id))
with check (is_published and learning_private.is_group_teacher(group_id));

create policy test_questions_read on public.test_questions for select to authenticated
using (exists (
  select 1 from public.tests t where t.id = test_id and learning_private.is_group_teacher(t.group_id)
));
create policy test_attempts_read on public.test_attempts for select to authenticated
using (exists (
  select 1 from public.tests t where t.id = test_id and (
    learning_private.is_group_teacher(t.group_id)
    or (student_id = (select auth.uid()) and learning_private.is_group_student(t.group_id))
  )
));

-- Exams: authenticated only reads (RLS picks rows); writes go through the RPCs above or the server (service_role).
revoke all on table public.test_sections, public.exam_sessions, public.exam_audio_plays
from public, anon, authenticated, service_role;
grant select on table public.test_sections, public.exam_sessions, public.exam_audio_plays to authenticated;
grant select, update on public.exam_sessions to service_role;
grant select, insert, update on public.exam_audio_plays to service_role;
-- exam_events: no policy; only record_exam_events writes it. The server reads it for the group's teacher (M8-05, M8-10).
revoke all on public.exam_events from public, anon, authenticated, service_role;
grant select on public.exam_events to service_role;
revoke all on function public.record_exam_events(uuid, uuid, jsonb, text, text)
from public, anon, authenticated, service_role;
grant execute on function public.record_exam_events(uuid, uuid, jsonb, text, text) to service_role;
-- /api/exam/audio reads the section's audio_path with the server client after use_exam_audio_play succeeds.
grant select on public.test_sections to service_role;
-- SEC-01: the exam routes call these with the service role and p_student_id after their SEB and consent checks;
-- authenticated keeps them for lockdown='off' only (learning_private.exam_student refuses proctored tests).
revoke all on function public.start_exam(uuid, text, uuid), public.exam_questions(uuid, uuid),
  public.save_exam_answers(uuid, jsonb, uuid, uuid, integer), public.use_exam_audio_play(uuid, uuid, uuid),
  public.save_exam_recording(uuid, uuid, text, text, uuid), public.submit_test(uuid, jsonb, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.start_exam(uuid, text, uuid), public.exam_questions(uuid, uuid),
  public.save_exam_answers(uuid, jsonb, uuid, uuid, integer), public.use_exam_audio_play(uuid, uuid, uuid),
  public.save_exam_recording(uuid, uuid, text, text, uuid), public.submit_test(uuid, jsonb, uuid)
to authenticated, service_role;

-- M8-05 + M8-10: only the group's teacher reads integrity reports; students have no policy and never see risk scores.
revoke all on public.integrity_reports from public, anon, authenticated, service_role;
grant select on public.integrity_reports to authenticated;
grant select, insert, update on public.integrity_reports to service_role;
create policy integrity_reports_teacher_read on public.integrity_reports for select to authenticated
using (exists (
  select 1 from public.exam_sessions e join public.tests t on t.id = e.test_id
  where e.id = integrity_reports.session_id and learning_private.is_group_teacher(t.group_id)
));
revoke all on function public.resume_exam(uuid) from public, anon, authenticated, service_role;
grant execute on function public.resume_exam(uuid) to authenticated;
revoke all on function public.delete_test(uuid), public.fix_answer_key(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.delete_test(uuid), public.fix_answer_key(uuid, text) to authenticated;
-- scripts/delete-account.ts finds the class folders of a deleted teacher in Storage.
grant select (id, teacher_id) on public.groups to service_role;

-- Students read no section directly (passage and audio come through exam_questions and the exam routes).
create policy test_sections_read on public.test_sections for select to authenticated
using (exists (
  select 1 from public.tests t where t.id = test_id and learning_private.is_group_teacher(t.group_id)
));
create policy exam_sessions_read on public.exam_sessions for select to authenticated
using (exists (
  select 1 from public.tests t where t.id = test_id and (
    learning_private.is_group_teacher(t.group_id)
    or (student_id = (select auth.uid()) and learning_private.is_group_student(t.group_id))
  )
));
-- Visible exactly when its session is visible (exam_sessions RLS applies inside the subquery).
create policy exam_audio_plays_read on public.exam_audio_plays for select to authenticated
using (exists (select 1 from public.exam_sessions e where e.id = session_id));

-- Rule 12: teacher replies explain course content, so the student cannot read them during an exam.
create policy escalations_read on public.escalations for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (student_id = (select auth.uid()) and learning_private.is_group_student(group_id) and not (select public.active_test_lock()))
);
create policy escalations_create on public.escalations for insert to authenticated
with check (student_id = (select auth.uid()) and learning_private.is_group_student(group_id));
create policy escalations_answer on public.escalations for update to authenticated
using (learning_private.is_group_teacher(group_id))
with check (status = 'answered' and learning_private.is_group_teacher(group_id));

create policy practice_sessions_read on public.practice_sessions for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (student_id = (select auth.uid()) and learning_private.is_group_student(group_id)
    and not (select public.active_test_lock())) -- rule 12: the AI feedback of earlier work
);
create policy activity_events_read on public.activity_events for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (student_id = (select auth.uid()) and learning_private.is_group_student(group_id))
);
create policy skill_mastery_read on public.skill_mastery for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (student_id = (select auth.uid()) and learning_private.is_group_student(group_id))
);

create policy weekly_reflections_read on public.weekly_reflections for select to authenticated
using (student_id = (select auth.uid()) and learning_private.is_group_student(group_id));
-- Weeks near today only: students write this table directly, and one row per week of any year would fill the database.
create policy weekly_reflections_create on public.weekly_reflections for insert to authenticated
with check (student_id = (select auth.uid()) and learning_private.is_group_student(group_id)
  and week_start between current_date - 60 and current_date + 60);
create policy weekly_reflections_update on public.weekly_reflections for update to authenticated
using (student_id = (select auth.uid()) and learning_private.is_group_student(group_id))
with check (student_id = (select auth.uid()) and learning_private.is_group_student(group_id)
  and week_start between current_date - 60 and current_date + 60);
create policy study_plan_items_read on public.study_plan_items for select to authenticated
using (student_id = (select auth.uid()) and learning_private.is_group_student(group_id));
create policy consents_own on public.consents for select to authenticated
using (student_id = (select auth.uid()));

create function learning_private.material_path_group(p_name text) returns uuid
language sql immutable strict set search_path = '' as $$
  select case
    when prefix collate "C" ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      and split_part(p_name, '/', 2) <> '' then prefix::uuid
  end
  from (select split_part(p_name, '/', 1) as prefix) parts;
$$;
revoke all on function learning_private.material_path_group(text) from public, anon, authenticated, service_role;
grant execute on function learning_private.material_path_group(text) to authenticated;

-- AUD-04: a teacher may store 100 MB over all their groups (materials + exam-audio), so one account cannot fill the shared
-- 1 GB. True when p_bytes more still fit for the teacher of p_group_id. Every file counts as at least 64 KiB, also when
-- its size is missing or malformed, so the number of files is bounded too.
-- There is no INSERT policy for these buckets: upload links and resumable sessions are authorised once, so a policy
-- cannot bound them. Only the server uploads, after it has checked the teacher, the group and this function.
-- shortcut: parallel uploads can overshoot by the files in flight; reserve bytes in a table if that is ever abused.
create function public.storage_quota_left(p_group_id uuid, p_bytes bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select sum(greatest(case when o.metadata ->> 'size' ~ '^[0-9]{1,15}$' then (o.metadata ->> 'size')::bigint end, 64 * 1024))
    from storage.objects o
    join public.groups g on g.id = learning_private.material_path_group(o.name)
    where o.bucket_id in ('materials', 'exam-audio') and g.teacher_id = target.teacher_id
  ), 0) + greatest(p_bytes, 64 * 1024) <= 100 * 1024 * 1024
  from public.groups target where target.id = p_group_id;
$$;
revoke all on function public.storage_quota_left(uuid, bigint) from public, anon, authenticated, service_role;
grant execute on function public.storage_quota_left(uuid, bigint) to service_role;

insert into storage.buckets (id, name, public, file_size_limit)
values ('materials', 'materials', false, 4 * 1024 * 1024);

-- Teachers keep reading their whole group folder; a student only objects of a material visible to them (M6-03).
create policy learning_materials_read on storage.objects for select to authenticated
using (bucket_id = 'materials' and (
  learning_private.is_group_teacher(learning_private.material_path_group(name))
  or exists (select 1 from public.materials m where m.file_url = objects.name and public.material_visible(m.id))
));
-- M7-03: listening audio for exams. The server uploads, the group teacher reads and deletes; students get a 60 s signed URL from the server (M7-04).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exam-audio', 'exam-audio', false, 4 * 1024 * 1024, array['audio/mpeg', 'audio/wav', 'audio/x-wav']);
create policy exam_audio_teacher_read on storage.objects for select to authenticated
using (bucket_id = 'exam-audio' and learning_private.is_group_teacher(learning_private.material_path_group(name)));
create policy exam_audio_teacher_remove on storage.objects for delete to authenticated
using (bucket_id = 'exam-audio' and learning_private.is_group_teacher(learning_private.material_path_group(name)));
-- M7-05: spoken exam answers. Only the server (service role, after save_exam_recording) writes; the group teacher reads.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exam-recordings', 'exam-recordings', false, 10 * 1024 * 1024, array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg']);
create policy exam_recordings_teacher_read on storage.objects for select to authenticated
using (bucket_id = 'exam-recordings' and learning_private.is_group_teacher(learning_private.material_path_group(name)));
create policy learning_materials_remove on storage.objects for delete to authenticated
using (bucket_id = 'materials' and learning_private.is_group_teacher(learning_private.material_path_group(name)));

-- Phase C: Additive Self-Learning Knowledge Base, Questions, Private Answers, Exercise Sets, Attempts & Responses.
create table public.knowledge_items (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  domain text not null default 'self_learning'
    constraint knowledge_items_domain_check check (domain in ('self_learning', 'classroom')),
  group_id uuid references public.groups(id) on delete cascade,
  language text not null
    constraint knowledge_items_language_check check (language in ('en-US', 'zh-CN', 'ja-JP', 'ko-KR', 'de-DE')),
  level_system text not null
    constraint knowledge_items_level_system_check check (level_system in ('CEFR', 'HSK')),
  display_level text not null,
  cefr_level text
    constraint knowledge_items_cefr_level_check check (cefr_level is null or cefr_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  kind text not null
    constraint knowledge_items_kind_check check (kind in ('theory', 'grammar', 'vocab', 'sentence_pattern')),
  topic text not null default '',
  title_vi text not null,
  title_target text not null default '',
  summary_vi text not null default '',
  body_vi text not null default '',
  examples jsonb not null default '[]'
    constraint knowledge_items_examples_check check (jsonb_typeof(examples) = 'array'),
  search_keywords text not null default '',
  search_text text generated always as (
    trim(
      coalesce(title_vi, '') || ' ' ||
      coalesce(title_target, '') || ' ' ||
      coalesce(topic, '') || ' ' ||
      coalesce(summary_vi, '') || ' ' ||
      coalesce(search_keywords, '')
    )
  ) stored,
  status text not null default 'draft'
    constraint knowledge_items_status_check check (status in ('draft', 'pending_review', 'verified', 'rejected', 'archived')),
  author_id uuid not null,
  reviewed_by uuid,
  reviewed_at timestamptz,
  source_attribution text not null default '',
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint knowledge_items_domain_group_check check (
    (domain = 'self_learning' and group_id is null) or (domain = 'classroom' and group_id is not null)
  ),
  constraint knowledge_items_verified_review_check check (
    status <> 'verified' or (reviewed_by is not null and reviewed_by <> author_id)
  )
);

create index knowledge_items_filter_idx
  on public.knowledge_items (domain, language, level_system, display_level, status);
create index knowledge_items_fts_idx
  on public.knowledge_items using gin (to_tsvector('simple', search_text));
create index knowledge_items_trgm_idx
  on public.knowledge_items using gin (search_text extensions.gin_trgm_ops);

create table public.exercise_sets (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  domain text not null default 'self_learning'
    constraint exercise_sets_domain_check check (domain in ('self_learning', 'classroom')),
  group_id uuid references public.groups(id) on delete cascade,
  language text not null
    constraint exercise_sets_language_check check (language in ('en-US', 'zh-CN', 'ja-JP', 'ko-KR', 'de-DE')),
  level_system text not null
    constraint exercise_sets_level_system_check check (level_system in ('CEFR', 'HSK')),
  display_level text not null,
  cefr_level text
    constraint exercise_sets_cefr_level_check check (cefr_level is null or cefr_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  skill text not null
    constraint exercise_sets_skill_check check (skill in ('reading', 'listening', 'writing', 'speaking', 'grammar', 'vocab', 'mixed')),
  mode text not null default 'practice'
    constraint exercise_sets_mode_check check (mode in ('practice', 'mock_test')),
  title_vi text not null,
  description_vi text not null default '',
  estimated_minutes integer not null default 5 check (estimated_minutes between 1 and 180),
  status text not null default 'draft'
    constraint exercise_sets_status_check check (status in ('draft', 'pending_review', 'verified', 'rejected', 'archived')),
  author_id uuid not null,
  reviewed_by uuid,
  reviewed_at timestamptz,
  source_attribution text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exercise_sets_domain_group_check check (
    (domain = 'self_learning' and group_id is null) or (domain = 'classroom' and group_id is not null)
  ),
  constraint exercise_sets_verified_review_check check (
    status <> 'verified' or (reviewed_by is not null and reviewed_by <> author_id)
  )
);

create index exercise_sets_filter_idx
  on public.exercise_sets (domain, language, level_system, display_level, status);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  exercise_set_id uuid not null references public.exercise_sets(id) on delete cascade,
  knowledge_item_id uuid references public.knowledge_items(id) on delete set null,
  domain text not null default 'self_learning'
    constraint questions_domain_check check (domain in ('self_learning', 'classroom')),
  group_id uuid references public.groups(id) on delete cascade,
  language text not null
    constraint questions_language_check check (language in ('en-US', 'zh-CN', 'ja-JP', 'ko-KR', 'de-DE')),
  level_system text not null
    constraint questions_level_system_check check (level_system in ('CEFR', 'HSK')),
  display_level text not null,
  cefr_level text
    constraint questions_cefr_level_check check (cefr_level is null or cefr_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  question_type text not null
    constraint questions_type_check check (question_type in ('mcq', 'fill_in_blank', 'sentence_ordering', 'reading', 'listening', 'open_response')),
  order_index integer not null default 0 check (order_index >= 0),
  prompt_vi text not null,
  prompt_target text not null default '',
  passage text,
  audio_url text,
  options jsonb not null default '[]'
    constraint questions_options_check check (jsonb_typeof(options) = 'array'),
  points integer not null default 1 check (points between 1 and 100),
  version integer not null default 1 check (version >= 1),
  status text not null default 'draft'
    constraint questions_status_check check (status in ('draft', 'pending_review', 'verified', 'rejected', 'archived')),
  author_id uuid not null,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint questions_domain_group_check check (
    (domain = 'self_learning' and group_id is null) or (domain = 'classroom' and group_id is not null)
  ),
  constraint questions_verified_review_check check (
    status <> 'verified' or (reviewed_by is not null and reviewed_by <> author_id)
  )
);

create index questions_set_order_idx
  on public.questions (exercise_set_id, order_index);

create table learning_private.question_answers (
  question_id uuid primary key references public.questions(id) on delete cascade,
  version integer not null default 1 check (version >= 1),
  accepted_answers text[] not null default '{}',
  normalizer_profile text not null
    constraint question_answers_normalizer_check check (normalizer_profile in ('en-US', 'zh-CN', 'exact')),
  static_explanation_vi text not null default '',
  distractor_notes_vi jsonb not null default '{}'
    constraint question_answers_distractor_check check (jsonb_typeof(distractor_notes_vi) = 'object'),
  updated_at timestamptz not null default now()
);

create table public.exercise_attempts (
  id uuid primary key default gen_random_uuid(),
  exercise_set_id uuid not null references public.exercise_sets(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  domain text not null default 'self_learning'
    constraint exercise_attempts_domain_check check (domain in ('self_learning', 'classroom')),
  group_id uuid references public.groups(id) on delete cascade,
  score numeric(5,2) not null default 0 check (score between 0 and 100),
  correct_count integer not null default 0 check (correct_count >= 0),
  total_count integer not null default 0 check (total_count >= 0),
  started_at timestamptz not null default now(),
  submitted_at timestamptz not null default now(),
  constraint exercise_attempts_domain_group_check check (
    (domain = 'self_learning' and group_id is null) or (domain = 'classroom' and group_id is not null)
  )
);

create index exercise_attempts_student_idx
  on public.exercise_attempts (student_id, domain, submitted_at desc);

create table public.exercise_responses (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.exercise_attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  domain text not null default 'self_learning'
    constraint exercise_responses_domain_check check (domain in ('self_learning', 'classroom')),
  group_id uuid references public.groups(id) on delete cascade,
  question_version integer not null default 1 check (question_version >= 1),
  submitted_answer jsonb not null,
  grade_status text not null
    constraint exercise_responses_grade_status_check check (grade_status in ('correct', 'incorrect', 'partially_correct')),
  score_ratio numeric(4,3) not null default 0 check (score_ratio between 0 and 1),
  graded_snapshot jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (attempt_id, question_id),
  constraint exercise_responses_domain_group_check check (
    (domain = 'self_learning' and group_id is null) or (domain = 'classroom' and group_id is not null)
  )
);

create index exercise_responses_attempt_idx
  on public.exercise_responses (attempt_id);

alter table public.knowledge_items enable row level security;
alter table public.exercise_sets enable row level security;
alter table public.questions enable row level security;
alter table learning_private.question_answers enable row level security;
alter table public.exercise_attempts enable row level security;
alter table public.exercise_responses enable row level security;

revoke all on table public.knowledge_items, public.exercise_sets, public.questions,
  public.exercise_attempts, public.exercise_responses
from public, anon, authenticated, service_role;

grant select on table public.knowledge_items, public.exercise_sets, public.questions,
  public.exercise_attempts, public.exercise_responses
to authenticated;

grant select, insert, update, delete on table public.knowledge_items, public.exercise_sets, public.questions,
  public.exercise_attempts, public.exercise_responses
to service_role;

revoke all on table learning_private.question_answers from public, anon, authenticated, service_role;
grant select, insert, update, delete on table learning_private.question_answers to service_role;

create or replace function public.upsert_question_answers(p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  affected integer := 0;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    return 0;
  end if;
  insert into learning_private.question_answers (
    question_id, version, accepted_answers, normalizer_profile, static_explanation_vi, distractor_notes_vi, updated_at
  )
  select
    (r->>'question_id')::uuid,
    coalesce((r->>'version')::integer, 1),
    coalesce(array(select jsonb_array_elements_text(coalesce(r->'accepted_answers', '[]'::jsonb))), '{}'::text[]),
    r->>'normalizer_profile',
    coalesce(r->>'static_explanation_vi', ''),
    coalesce(r->'distractor_notes_vi', '{}'::jsonb),
    coalesce((r->>'updated_at')::timestamptz, now())
  from jsonb_array_elements(p_rows) as r
  on conflict (question_id) do update set
    version = excluded.version,
    accepted_answers = excluded.accepted_answers,
    normalizer_profile = excluded.normalizer_profile,
    static_explanation_vi = excluded.static_explanation_vi,
    distractor_notes_vi = excluded.distractor_notes_vi,
    updated_at = excluded.updated_at;
  get diagnostics affected = row_count;
  return affected;
end;
$$;

create or replace function public.get_question_answers(p_question_ids uuid[])
returns table (
  question_id uuid,
  version integer,
  accepted_answers text[],
  normalizer_profile text,
  static_explanation_vi text,
  distractor_notes_vi jsonb
) language sql security definer set search_path = '' as $$
  select qa.question_id, qa.version, qa.accepted_answers, qa.normalizer_profile, qa.static_explanation_vi, qa.distractor_notes_vi
  from learning_private.question_answers qa
  where qa.question_id = any(coalesce(p_question_ids, '{}'::uuid[]));
$$;

revoke all on function
  public.upsert_question_answers(jsonb),
  public.get_question_answers(uuid[])
from public, anon, authenticated, service_role;

grant execute on function
  public.upsert_question_answers(jsonb),
  public.get_question_answers(uuid[])
to service_role;

-- AUD-04: one graded self-learning attempt and all its responses, saved whole or not at all. Server only: the route has
-- checked the student, the exam lock and the questions, and graded in TypeScript. Runs with the caller's own rights.
create or replace function public.save_self_learn_attempt(
  p_student_id uuid, p_exercise_set_id uuid, p_score numeric, p_correct_count integer, p_total_count integer, p_responses jsonb,
  p_attempt_id uuid default null -- chosen by the page, so a resend after a lost connection is not a second attempt
)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_attempt_id uuid;
  saved integer;
begin
  insert into public.exercise_attempts (id, exercise_set_id, student_id, score, correct_count, total_count)
  values (coalesce(p_attempt_id, gen_random_uuid()), p_exercise_set_id, p_student_id, p_score, p_correct_count, p_total_count)
  on conflict (id) do nothing
  returning id into v_attempt_id;
  if v_attempt_id is null then
    -- Only the very same answers: other answers under an old id would be graded and shown without being recorded.
    if exists (select 1 from public.exercise_attempts a
      where a.id = p_attempt_id and a.student_id = p_student_id and a.exercise_set_id = p_exercise_set_id)
      and not exists (
        select 1 from jsonb_to_recordset(p_responses) as r(question_id uuid, submitted_answer jsonb)
        where not exists (select 1 from public.exercise_responses e
          where e.attempt_id = p_attempt_id and e.question_id = r.question_id and e.submitted_answer = r.submitted_answer)
      ) then
      return p_attempt_id;
    end if;
    raise exception 'attempt id already used' using errcode = '22023';
  end if;
  if (select count(*) from public.exercise_attempts a
      where a.student_id = p_student_id and a.submitted_at > now() - interval '1 day') > 60 then
    raise exception 'Bạn đã nộp 60 bài tự luyện trong 24 giờ qua. Hãy nghỉ một chút rồi làm tiếp.';
  end if;
  insert into public.exercise_responses (
    attempt_id, question_id, student_id, question_version, submitted_answer, grade_status, score_ratio, graded_snapshot
  )
  select v_attempt_id, r.question_id, p_student_id, r.question_version, r.submitted_answer, r.grade_status, r.score_ratio, r.graded_snapshot
  from jsonb_to_recordset(p_responses) as r(
    question_id uuid, question_version integer, submitted_answer jsonb, grade_status text, score_ratio numeric, graded_snapshot jsonb
  );
  get diagnostics saved = row_count;
  if saved = 0 or saved is distinct from p_total_count then
    raise exception 'responses do not match total_count' using errcode = '22023';
  end if;
  return v_attempt_id;
end;
$$;
revoke all on function public.save_self_learn_attempt(uuid, uuid, numeric, integer, integer, jsonb, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.save_self_learn_attempt(uuid, uuid, numeric, integer, integer, jsonb, uuid) to service_role;

-- A finished practice and the mastery it leads to, saved together or not at all: a resend after a failure would
-- otherwise find the session saved and never move the mastery. Server only; the route computes both.
create or replace function public.save_practice(
  p_id uuid, p_group_id uuid, p_student_id uuid, p_mode text, p_topic text, p_input_summary text, p_duration_seconds integer,
  p_ai_feedback jsonb, p_score numeric, p_skill text, p_mastery numeric
)
returns uuid language plpgsql set search_path = '' as $$
begin
  insert into public.practice_sessions (id, group_id, student_id, mode, topic, input_summary, duration_seconds, ai_feedback, score)
  values (p_id, p_group_id, p_student_id, p_mode, p_topic, p_input_summary, p_duration_seconds, p_ai_feedback, p_score);
  insert into public.skill_mastery (group_id, student_id, skill, mastery_prob, updated_at)
  values (p_group_id, p_student_id, p_skill, p_mastery, now())
  on conflict (group_id, student_id, skill) do update set mastery_prob = excluded.mastery_prob, updated_at = excluded.updated_at;
  return p_id;
end;
$$;
revoke all on function public.save_practice(uuid, uuid, uuid, text, text, text, integer, jsonb, numeric, text, numeric)
from public, anon, authenticated, service_role;
grant execute on function public.save_practice(uuid, uuid, uuid, text, text, text, integer, jsonb, numeric, text, numeric) to service_role;

-- S2-08: Vietnamese meanings made by AI for text of verified practice questions, shared by every student. Server only;
-- holds no student id. Writes are bounded by the self-learning AI caps.
-- To correct a wrong meaning the owner edits or removes its row in the SQL editor; the next request asks AI again.
create table public.translation_cache (
  language text not null
    constraint translation_cache_language_check check (language in ('en-US', 'zh-CN', 'ja-JP', 'ko-KR', 'de-DE')),
  source_text text not null
    constraint translation_cache_source_check check (char_length(source_text) between 1 and 300),
  meaning_vi text not null
    constraint translation_cache_meaning_check check (char_length(meaning_vi) between 1 and 1000),
  created_at timestamptz not null default now(),
  primary key (language, source_text)
);

alter table public.translation_cache enable row level security;
revoke all on table public.translation_cache from public, anon, authenticated, service_role;
grant select, insert on table public.translation_cache to service_role;

create policy knowledge_items_read on public.knowledge_items for select to authenticated
using (
  (status = 'verified' and domain = 'self_learning' and not (select public.active_test_lock()))
  or (domain = 'classroom' and (
    learning_private.is_group_teacher(group_id)
    or (status = 'verified' and learning_private.is_group_student(group_id) and not (select public.active_test_lock()))
  ))
);

create policy exercise_sets_read on public.exercise_sets for select to authenticated
using (
  (status = 'verified' and domain = 'self_learning' and not (select public.active_test_lock()))
  or (domain = 'classroom' and (
    learning_private.is_group_teacher(group_id)
    or (status = 'verified' and learning_private.is_group_student(group_id) and not (select public.active_test_lock()))
  ))
);

create policy questions_read on public.questions for select to authenticated
using (
  (status = 'verified' and domain = 'self_learning' and not (select public.active_test_lock()))
  or (domain = 'classroom' and (
    learning_private.is_group_teacher(group_id)
    or (status = 'verified' and learning_private.is_group_student(group_id) and not (select public.active_test_lock()))
  ))
);

create policy exercise_attempts_read on public.exercise_attempts for select to authenticated
using (
  (student_id = (select auth.uid()) and not (select public.active_test_lock()))
  or (domain = 'classroom' and group_id is not null and learning_private.is_group_teacher(group_id))
);

create policy exercise_responses_read on public.exercise_responses for select to authenticated
using (
  (student_id = (select auth.uid()) and not (select public.active_test_lock()))
  or (domain = 'classroom' and group_id is not null and learning_private.is_group_teacher(group_id))
);

commit;
