-- Rule 12 interim: tutor and practice routes return 423 while the student is taking a test (until M7-07).
-- Idempotent: safe to run more than once on an existing project.
begin;

-- True while the caller has started a test and not submitted it (rule 12 interim until exam_sessions, M7-07).
-- shortcut: an untimed test locks for 3 hours from its start; exam_sessions.status replaces this in M7-07.
create or replace function public.active_test_lock() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from learning_private.test_starts s
    join public.tests t on t.id = s.test_id
    where s.student_id = (select auth.uid())
      and not exists (select 1 from public.test_attempts a where a.test_id = s.test_id and a.student_id = s.student_id)
      and now() < least(coalesce(s.deadline, s.started_at + interval '3 hours'), coalesce(t.due_date, 'infinity'::timestamptz))
  );
$$;

revoke all on function public.active_test_lock() from public, anon, authenticated, service_role;
grant execute on function public.active_test_lock() to authenticated;

commit;
