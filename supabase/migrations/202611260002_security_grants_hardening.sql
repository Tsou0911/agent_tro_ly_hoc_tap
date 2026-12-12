-- Security hardening migration: least-privilege service_role grants & test_questions RLS lock-down.
-- Idempotent: safe to apply to existing Supabase projects.
begin;

-- 1. Least-privilege table grants required by server routes using createAdminClient() (service_role)
--    after session() + requireGroup() verification:
--    - POST /api/chat & POST /api/practice: insert on practice_sessions, activity_events; select(id) on practice_sessions
--    - POST /api/practice: select, insert, update on skill_mastery (upsert on group_id, student_id, skill)
--    - DELETE /api/groups: select, delete on memberships (WHERE group_id, student_id)
--    - DELETE /api/materials/upload: select, delete on materials, material_chunks (WHERE id, group_id + cascade)
grant insert on public.practice_sessions, public.activity_events to service_role;
grant select (id) on public.practice_sessions to service_role;
grant select, insert, update on public.skill_mastery to service_role;
grant select, delete on public.memberships, public.materials, public.material_chunks to service_role;
grant usage on schema learning_private to service_role;
grant execute on function learning_private.log_practice_completion() to service_role;

-- 2. Hard Rule 3: Students must never read test_questions (correct_answer / rubric) directly.
--    Direct SELECT on public.test_questions is restricted strictly to the group's teacher;
--    students access prompt/options/points exclusively via SECURITY DEFINER public.list_test_questions(uuid).
alter table public.test_questions enable row level security;
revoke insert, update, delete on public.test_questions from public, anon, authenticated, service_role;

drop policy if exists test_questions_read on public.test_questions;
create policy test_questions_read on public.test_questions for select to authenticated
using (exists (
  select 1 from public.tests t where t.id = test_id and learning_private.is_group_teacher(t.group_id)
));

commit;
