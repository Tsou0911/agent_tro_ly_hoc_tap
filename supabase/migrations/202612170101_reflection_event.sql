-- P1-02: the weekly reflection chat logs 'reflection_done' to activity_events (rule 10).
-- Idempotent: safe to run more than once on an existing project.
begin;

-- Same name Postgres gave the old inline check, now explicit in schema.sql.
alter table public.activity_events drop constraint if exists activity_events_event_type_check;
alter table public.activity_events add constraint activity_events_event_type_check
  check (event_type in ('test_completed', 'listening_done', 'speaking_done', 'writing_done', 'doc_question', 'reflection_done')) not valid;
-- Old rows already pass (the new set only adds a value); validating separately avoids a table scan under ACCESS EXCLUSIVE.
alter table public.activity_events validate constraint activity_events_event_type_check;

commit;
