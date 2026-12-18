-- M8-05 + M8-10: integrity reports of proctored exams, the teacher's decision, and reopening a locked exam.
-- Idempotent: safe to run more than once.
begin;

alter table public.exam_sessions
  add column if not exists unlocked_at timestamptz,
  add column if not exists unlocked_by uuid constraint exam_sessions_unlocked_by_fkey references public.profiles(id) on delete set null;

create table if not exists public.integrity_reports (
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
revoke all on public.integrity_reports from public, anon, authenticated, service_role;
grant select on public.integrity_reports to authenticated;
grant select, insert, update on public.integrity_reports to service_role;
grant select on public.exam_events to service_role;
drop policy if exists integrity_reports_teacher_read on public.integrity_reports;
create policy integrity_reports_teacher_read on public.integrity_reports for select to authenticated
using (exists (
  select 1 from public.exam_sessions e join public.tests t on t.id = e.test_id
  where e.id = integrity_reports.session_id and learning_private.is_group_teacher(t.group_id)
));

drop function if exists public.resume_exam(uuid);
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
  set status = 'active', deadline = new_deadline, unlocked_at = clock_timestamp(), unlocked_by = (select auth.uid())
  where s.id = p_session_id;
  if new_deadline <= clock_timestamp() then
    perform learning_private.submit_attempt(exam.id, exam_session.student_id, '{}');
    return 'submitted';
  end if;
  return 'active';
end;
$$;
revoke all on function public.resume_exam(uuid) from public, anon, authenticated, service_role;
grant execute on function public.resume_exam(uuid) to authenticated;

commit;
