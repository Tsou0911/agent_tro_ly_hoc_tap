-- Idempotent: safe to run more than once on an existing project.
begin;

-- A session locked by the violation policy may be resumed with its time given back (resume_exam), so it locks past its deadline.
-- shortcut: 24 hours at most, so a forgotten session does not block studying for good; a later resume is not covered.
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
    join public.tests t on t.id = e.test_id
    where e.student_id = (select auth.uid()) and (
      (e.status = 'active' and now() < coalesce(e.deadline, e.started_at + interval '3 hours'))
      or (e.status = 'locked' and now() < least(e.started_at + interval '24 hours', coalesce(t.due_date, 'infinity'::timestamptz)))
    )
  );
$$;

-- Rule 12: teacher replies explain course content, so the student cannot read them during an exam.
drop policy if exists escalations_read on public.escalations;
create policy escalations_read on public.escalations for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (student_id = (select auth.uid()) and learning_private.is_group_student(group_id) and not (select public.active_test_lock()))
);

commit;
