-- Phase C: Additive Self-Learning Knowledge Base, Questions, Private Answers, Exercise Sets, Attempts & Responses.
-- Preserves legacy test_questions and practice_sets untouched.
-- Idempotent: safe to run more than once on an existing project.
begin;

create extension if not exists pg_trgm with schema extensions;

-- 1. Knowledge items (theory, grammar, vocab, sentence patterns) — separate from gradable questions.
create table if not exists public.knowledge_items (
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

create index if not exists knowledge_items_filter_idx
  on public.knowledge_items (domain, language, level_system, display_level, status);
create index if not exists knowledge_items_fts_idx
  on public.knowledge_items using gin (to_tsvector('simple', search_text));
create index if not exists knowledge_items_trgm_idx
  on public.knowledge_items using gin (search_text extensions.gin_trgm_ops);

-- 2. Exercise sets (practice packs or mock tests).
create table if not exists public.exercise_sets (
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

create index if not exists exercise_sets_filter_idx
  on public.exercise_sets (domain, language, level_system, display_level, status);

-- 3. Gradable questions (public prompt/options only; answer keys live in learning_private.question_answers).
create table if not exists public.questions (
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
    constraint questions_type_check check (question_type in ('mcq', 'fill_in_blank', 'sentence_ordering', 'reading', 'listening')),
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

create index if not exists questions_set_order_idx
  on public.questions (exercise_set_id, order_index);

-- 4. Private answer keys & static explanations (ZERO anon/authenticated grants; service_role only).
create table if not exists learning_private.question_answers (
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

-- 5. Exercise attempts & deterministic graded responses (written server-side only).
create table if not exists public.exercise_attempts (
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

create index if not exists exercise_attempts_student_idx
  on public.exercise_attempts (student_id, domain, submitted_at desc);

create table if not exists public.exercise_responses (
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

create index if not exists exercise_responses_attempt_idx
  on public.exercise_responses (attempt_id);

-- 6. RLS & least-privilege grants.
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

-- Server-only SECURITY DEFINER RPCs for learning_private.question_answers (avoids PostgREST PGRST106 on non-public schema).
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

drop policy if exists knowledge_items_read on public.knowledge_items;
create policy knowledge_items_read on public.knowledge_items for select to authenticated
using (
  (status = 'verified' and domain = 'self_learning' and not (select public.active_test_lock()))
  or (domain = 'classroom' and (
    learning_private.is_group_teacher(group_id)
    or (status = 'verified' and learning_private.is_group_student(group_id) and not (select public.active_test_lock()))
  ))
);

drop policy if exists exercise_sets_read on public.exercise_sets;
create policy exercise_sets_read on public.exercise_sets for select to authenticated
using (
  (status = 'verified' and domain = 'self_learning' and not (select public.active_test_lock()))
  or (domain = 'classroom' and (
    learning_private.is_group_teacher(group_id)
    or (status = 'verified' and learning_private.is_group_student(group_id) and not (select public.active_test_lock()))
  ))
);

drop policy if exists questions_read on public.questions;
create policy questions_read on public.questions for select to authenticated
using (
  (status = 'verified' and domain = 'self_learning' and not (select public.active_test_lock()))
  or (domain = 'classroom' and (
    learning_private.is_group_teacher(group_id)
    or (status = 'verified' and learning_private.is_group_student(group_id) and not (select public.active_test_lock()))
  ))
);

drop policy if exists exercise_attempts_read on public.exercise_attempts;
create policy exercise_attempts_read on public.exercise_attempts for select to authenticated
using (
  (student_id = (select auth.uid()) and not (select public.active_test_lock()))
  or (domain = 'classroom' and group_id is not null and learning_private.is_group_teacher(group_id))
);

drop policy if exists exercise_responses_read on public.exercise_responses;
create policy exercise_responses_read on public.exercise_responses for select to authenticated
using (
  (student_id = (select auth.uid()) and not (select public.active_test_lock()))
  or (domain = 'classroom' and group_id is not null and learning_private.is_group_teacher(group_id))
);

commit;
