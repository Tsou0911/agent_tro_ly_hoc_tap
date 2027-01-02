-- Audit Pass 1/2 (Rule 12): block student reads on tutor_messages and student_memory while an exam/test lock is active.
-- Idempotent: safe to run more than once on an existing project.
begin;

drop policy if exists tutor_messages_own on public.tutor_messages;
create policy tutor_messages_own on public.tutor_messages for select to authenticated
using (student_id = (select auth.uid()) and learning_private.is_group_student(group_id) and not (select public.active_test_lock()));

drop policy if exists student_memory_own on public.student_memory;
create policy student_memory_own on public.student_memory for select to authenticated
using (student_id = (select auth.uid()) and learning_private.is_group_student(group_id) and not (select public.active_test_lock()));

commit;
