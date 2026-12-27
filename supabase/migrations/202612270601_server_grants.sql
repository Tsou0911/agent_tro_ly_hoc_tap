-- Idempotent: safe to run more than once on an existing project.
-- The server moves the due date of an expired draft; a teacher's browser cannot.
begin;

grant select (id, group_id), update (is_published, due_date) on public.tests to service_role;

commit;
