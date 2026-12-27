-- Idempotent: safe to run more than once on an existing project.
-- Two autosaves of one page can arrive in the wrong order; the older one no longer overwrites the newer answers.
-- Run before deploying the code that sends p_page and p_seq. Older code keeps working: both default to null.
begin;

alter table public.exam_sessions add column if not exists draft_page uuid;
alter table public.exam_sessions add column if not exists draft_seq integer;

drop function if exists public.save_exam_answers(uuid, jsonb, uuid);
create or replace function public.save_exam_answers(p_session_id uuid, p_answers jsonb, p_student_id uuid default null,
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

revoke all on function public.save_exam_answers(uuid, jsonb, uuid, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.save_exam_answers(uuid, jsonb, uuid, uuid, integer) to authenticated, service_role;

commit;
