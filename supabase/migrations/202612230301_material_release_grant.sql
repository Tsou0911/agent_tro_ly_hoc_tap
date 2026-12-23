-- Idempotent: safe to run more than once on an existing project.
begin;

-- PATCH /api/materials writes the opening date and the prerequisite with the service role after checking the teacher owns
-- the group. This grant was missing, so every save was refused.
grant update (release_at, prerequisite_id) on public.materials to service_role;

commit;
