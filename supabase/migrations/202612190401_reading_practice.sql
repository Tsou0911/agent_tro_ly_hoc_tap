-- M9-03 A: reading practice ('reading' sessions and the 'reading_done' event). Apply before deploying the code.
-- Idempotent: safe to run more than once on an existing project.
begin;

-- Old rows already pass (each new set only adds a value); validating separately avoids a table scan under ACCESS EXCLUSIVE.
alter table public.practice_sessions drop constraint if exists practice_sessions_mode_check;
alter table public.practice_sessions add constraint practice_sessions_mode_check
  check (mode in ('listening', 'speaking', 'writing', 'image', 'reading')) not valid;
alter table public.practice_sessions validate constraint practice_sessions_mode_check;

alter table public.activity_events drop constraint if exists activity_events_event_type_check;
alter table public.activity_events add constraint activity_events_event_type_check
  check (event_type in ('test_completed', 'listening_done', 'speaking_done', 'writing_done', 'doc_question', 'reflection_done', 'mewmew_question', 'reading_done')) not valid;
alter table public.activity_events validate constraint activity_events_event_type_check;

create or replace function learning_private.log_practice_completion() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.mode in ('listening', 'speaking', 'writing', 'reading') then
    insert into public.activity_events (group_id, student_id, event_type, numeric_value, metadata, created_at)
    values (
      new.group_id, new.student_id, new.mode || '_done',
      case when new.mode = 'speaking' then new.duration_seconds::numeric / 60 else 1 end,
      jsonb_build_object('practice_session_id', new.id), new.created_at
    );
  end if;
  return new;
end;
$$;

commit;
