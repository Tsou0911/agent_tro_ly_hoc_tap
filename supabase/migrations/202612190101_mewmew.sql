-- M9-02a: Mewmew chat history, the 'mewmew_question' event and its 30-day retention. Apply before deploying the code.
-- Idempotent: safe to run more than once on an existing project.
begin;

-- Mewmew chat history (M9-02a). Written only by /api/mewmew with the server client; context_key is one exercise, one conversation.
-- Never holds the exercise text, the student's draft or pasted material. run_retention deletes rows after 30 days.
create table if not exists public.mewmew_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  context_key text not null constraint mewmew_messages_context_key_check check (char_length(context_key) between 1 and 120),
  role text not null constraint mewmew_messages_role_check check (role in ('user', 'assistant')),
  content text not null constraint mewmew_messages_content_check check (char_length(content) between 1 and 4000),
  response_type text constraint mewmew_messages_response_type_check
    check (response_type in ('chat', 'answer', 'refused', 'offtopic', 'no_source')),
  citations jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index if not exists mewmew_messages_owner_idx on public.mewmew_messages (group_id, student_id, context_key, created_at desc);

alter table public.mewmew_messages enable row level security;
revoke all on table public.mewmew_messages from public, anon, authenticated, service_role;
grant select on public.mewmew_messages to authenticated;
grant select, insert, delete on public.mewmew_messages to service_role;

drop policy if exists mewmew_messages_own on public.mewmew_messages;
create policy mewmew_messages_own on public.mewmew_messages for select to authenticated
using (student_id = (select auth.uid()) and learning_private.is_group_student(group_id) and not (select public.active_test_lock()));

alter table public.activity_events drop constraint if exists activity_events_event_type_check;
alter table public.activity_events add constraint activity_events_event_type_check
  check (event_type in ('test_completed', 'listening_done', 'speaking_done', 'writing_done', 'doc_question', 'reflection_done', 'mewmew_question')) not valid;
-- Old rows already pass (the new set only adds a value); validating separately avoids a table scan under ACCESS EXCLUSIVE.
alter table public.activity_events validate constraint activity_events_event_type_check;

drop function if exists public.run_retention();
-- M8-14: daily retention (PLATFORM_DESIGN §2.5), run by /api/cron/retention with the service role.
-- Finalizes exams left open past their deadline from the answers autosaved in time (submit_attempt grades only those),
-- deletes telemetry older than 180 days and Mewmew chats older than 30 days, and lists exam recordings older than a year for the route to remove from
-- Storage (objects must go through the Storage API, not a row delete). Locked sessions wait for the teacher (M8-10).
create function public.run_retention() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  open_session record;
  finalized integer := 0;
  events_deleted integer;
  mewmew_deleted integer;
  old_recordings text[];
begin
  for open_session in
    select s.id, s.test_id, s.student_id from public.exam_sessions s
    where s.status = 'active' and s.deadline < now() - interval '5 minutes'
    order by s.deadline limit 500
  loop
    begin
      perform learning_private.submit_attempt(open_session.test_id, open_session.student_id, '{}'::jsonb);
      finalized := finalized + 1;
    exception when others then
      -- Not gradable (e.g. already has an attempt): close it so the sweep does not retry it every day.
      update public.exam_sessions s set status = 'expired' where s.id = open_session.id and s.status = 'active';
    end;
  end loop;
  delete from public.exam_events e where e.server_at < now() - interval '180 days'; -- destructive: ok (retention policy §2.5; runtime only, running the migration deletes nothing)
  get diagnostics events_deleted = row_count;
  delete from public.mewmew_messages m where m.created_at < now() - interval '30 days'; -- destructive: ok (M9-02a, approved by the owner 2026-12-19; runtime only)
  get diagnostics mewmew_deleted = row_count;
  select coalesce(array_agg(o.name), '{}') into old_recordings from (
    select o.name from storage.objects o
    where o.bucket_id = 'exam-recordings' and o.created_at < now() - interval '1 year'
    order by o.created_at limit 1000
  ) o;
  return jsonb_build_object('finalized', finalized, 'events_deleted', events_deleted, 'mewmew_deleted', mewmew_deleted,
    'old_recordings', to_jsonb(old_recordings));
end;
$$;

revoke all on function public.run_retention() from public, anon, authenticated, service_role;
grant execute on function public.run_retention() to service_role;

commit;
