-- Idempotent: safe to run more than once on an existing project.
-- A student edits their real name and an optional nickname through the server; nobody can edit a role.
begin;

alter table public.profiles add column if not exists nickname text;
alter table public.profiles drop constraint if exists profiles_nickname_length;
alter table public.profiles add constraint profiles_nickname_length check (char_length(nickname) between 1 and 50);
grant select (id), update (full_name, nickname) on public.profiles to service_role;

commit;
