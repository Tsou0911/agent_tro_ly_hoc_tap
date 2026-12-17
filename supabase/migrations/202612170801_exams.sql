-- M7-01: 4-skill exams (PLATFORM_DESIGN §2.4, §2.5 without exam_events/integrity, which are M8).
-- Idempotent: safe to run more than once on an existing project.
begin;

alter table public.tests
  add column if not exists shuffle_questions boolean not null default false,
  add column if not exists shuffle_options boolean not null default false,
  add column if not exists lockdown text not null default 'off'
    constraint tests_lockdown_check check (lockdown in ('off', 'web', 'strict')),
  add column if not exists violation_policy text not null default 'warn'
    constraint tests_violation_policy_check check (violation_policy in ('log', 'warn', 'lock', 'submit')),
  add column if not exists max_violations integer not null default 3
    constraint tests_max_violations_check check (max_violations between 1 and 100);

create table if not exists public.test_sections (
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

-- A question may only sit in a section of its own test (composite key), so exam_questions never shows another test's passage.
alter table public.test_questions add column if not exists section_id uuid;
alter table public.test_questions drop constraint if exists test_questions_section_fkey;
alter table public.test_questions add constraint test_questions_section_fkey
  foreign key (section_id, test_id) references public.test_sections (id, test_id) on delete cascade;
alter table public.test_questions drop constraint if exists test_questions_question_type_check;
alter table public.test_questions add constraint test_questions_question_type_check
  check (question_type in ('mcq', 'short_answer', 'gap_fill', 'reading', 'listening', 'speaking', 'essay'));
-- Replaces the unnamed check (auto-named test_questions_check): speaking, like essay, is graded by rubric.
alter table public.test_questions drop constraint if exists test_questions_check;
alter table public.test_questions drop constraint if exists test_questions_answer_key_check;
alter table public.test_questions add constraint test_questions_answer_key_check check (
  (question_type in ('essay', 'speaking') and correct_answer is null)
  or (question_type not in ('essay', 'speaking') and correct_answer is not null and btrim(correct_answer) <> '')
);

create table if not exists public.exam_sessions (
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
  unique (test_id, student_id)
);

create table if not exists public.exam_audio_plays (
  session_id uuid not null references public.exam_sessions(id) on delete cascade,
  section_id uuid not null references public.test_sections(id) on delete cascade,
  plays_used integer not null default 0 check (plays_used between 0 and 5),
  primary key (session_id, section_id)
);

create index if not exists exam_sessions_student_idx on public.exam_sessions (student_id, status);

alter table public.test_sections enable row level security;
alter table public.exam_sessions enable row level security;
alter table public.exam_audio_plays enable row level security;

-- Starts (or resumes) the caller's exam session. order_seed is server-made and below 2^53 so JSON keeps it exact.
create or replace function public.start_exam(p_test_id uuid, p_client_kind text) returns public.exam_sessions
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  exam public.tests%rowtype;
  exam_session public.exam_sessions%rowtype;
  started timestamptz;
begin
  select * into exam from public.tests t where t.id = p_test_id;
  if not found or not exam.is_published or not learning_private.is_group_student(exam.group_id) then
    raise insufficient_privilege;
  end if;
  if exists (select 1 from public.test_attempts a where a.test_id = p_test_id and a.student_id = caller_id) then
    raise unique_violation using message = 'Bài kiểm tra đã được nộp.';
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
      least(exam.due_date, started + make_interval(mins => exam.time_limit_mins))
    )
    on conflict (test_id, student_id) do nothing;
    select * into exam_session from public.exam_sessions s where s.test_id = p_test_id and s.student_id = caller_id;
  end if;

  if exam_session.status = 'submitted' then
    raise unique_violation using message = 'Bài kiểm tra đã được nộp.';
  end if;
  if exam_session.status = 'expired' or clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;
  return exam_session;
end;
$$;

-- The caller's questions for an active session, never correct_answer or rubric (AGENTS rule 3).
-- Order (mirrored by src/lib/exam/shuffle.ts): section order_index (no section first), then
-- md5(order_seed || ':' || question_id) in "C" order when shuffle_questions, else order_index.
-- Options, when shuffle_options: md5(order_seed || ':' || question_id || ':' || option_text) in "C" order.
create or replace function public.exam_questions(p_session_id uuid)
returns table (
  id uuid, section_id uuid, display_order integer, question_type text, prompt text, options jsonb, points numeric,
  section_title text, section_time_limit_mins integer, passage text, max_plays integer
)
language plpgsql security definer set search_path = '' as $$
declare
  exam_session public.exam_sessions%rowtype;
  exam public.tests%rowtype;
begin
  select * into exam_session from public.exam_sessions s where s.id = p_session_id and s.student_id = (select auth.uid());
  if not found then
    raise insufficient_privilege;
  end if;
  select * into exam from public.tests t where t.id = exam_session.test_id;
  if not exam.is_published or not learning_private.is_group_student(exam.group_id) then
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

-- Rule 12: a started test or an active/locked exam session locks the AI routes (423).
-- shortcut: an untimed test or exam locks for 3 hours from its start; M7-07 moves the routes to exam_sessions.status.
create or replace function public.active_test_lock() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from learning_private.test_starts s
    join public.tests t on t.id = s.test_id
    where s.student_id = (select auth.uid())
      and not exists (select 1 from public.test_attempts a where a.test_id = s.test_id and a.student_id = s.student_id)
      and now() < least(coalesce(s.deadline, s.started_at + interval '3 hours'), coalesce(t.due_date, 'infinity'::timestamptz))
  ) or exists (
    select 1 from public.exam_sessions e
    where e.student_id = (select auth.uid()) and e.status in ('active', 'locked')
      and now() < coalesce(e.deadline, e.started_at + interval '3 hours')
  );
$$;

-- Exams: authenticated only reads (RLS picks rows); writes go through the RPCs above or the server (service_role).
revoke all on table public.test_sections, public.exam_sessions, public.exam_audio_plays
from public, anon, authenticated, service_role;
grant select on table public.test_sections, public.exam_sessions, public.exam_audio_plays to authenticated;
grant select, update on public.exam_sessions to service_role;
grant select, insert, update on public.exam_audio_plays to service_role;
revoke all on function public.start_exam(uuid, text), public.exam_questions(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.start_exam(uuid, text), public.exam_questions(uuid)
to authenticated;

-- Students read no section directly (passage and audio come through exam_questions and the exam routes).
drop policy if exists test_sections_read on public.test_sections;
create policy test_sections_read on public.test_sections for select to authenticated
using (exists (
  select 1 from public.tests t where t.id = test_id and learning_private.is_group_teacher(t.group_id)
));
drop policy if exists exam_sessions_read on public.exam_sessions;
create policy exam_sessions_read on public.exam_sessions for select to authenticated
using (exists (
  select 1 from public.tests t where t.id = test_id and (
    learning_private.is_group_teacher(t.group_id)
    or (student_id = (select auth.uid()) and learning_private.is_group_student(t.group_id))
  )
));
-- Visible exactly when its session is visible (exam_sessions RLS applies inside the subquery).
drop policy if exists exam_audio_plays_read on public.exam_audio_plays;
create policy exam_audio_plays_read on public.exam_audio_plays for select to authenticated
using (exists (select 1 from public.exam_sessions e where e.id = session_id));

commit;
