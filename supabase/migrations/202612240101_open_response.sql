-- Idempotent: safe to run more than once on an existing project.
begin;

-- S2-13: writing tasks and spoken answers of the self-learning bank; done or not, never right or wrong.
alter table public.questions drop constraint if exists questions_type_check;
alter table public.questions add constraint questions_type_check
  check (question_type in ('mcq', 'fill_in_blank', 'sentence_ordering', 'reading', 'listening', 'open_response'));

-- Keep least-privilege grants identical between fresh schema.sql installs and migrated projects.
revoke all on function public.preview_group_invite(text) from service_role;

commit;
