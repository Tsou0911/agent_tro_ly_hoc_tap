-- M8-14: run_retention finalizes abandoned exams from their drafts, deletes telemetry over 180 days and Mewmew chats over 30 days, lists old
-- recordings, and leaves running and locked exams alone. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000019aa', 'rt-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000019ab', 'rt-student@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000019a1', '00000000-0000-4000-8000-0000000019aa', 'RT');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000019a1', '00000000-0000-4000-8000-0000000019ab');
insert into public.tests (id, group_id, creator_id, title, time_limit_mins, is_published, lockdown)
select ('00000000-0000-4000-8000-0000000019b' || n)::uuid, '00000000-0000-4000-8000-0000000019a1', '00000000-0000-4000-8000-0000000019aa', 'T' || n, 30, true, 'web'
from generate_series(1, 3) n;
insert into public.test_questions (id, test_id, order_index, question_type, prompt, options, correct_answer, points)
select ('00000000-0000-4000-8000-0000000019c' || n)::uuid, ('00000000-0000-4000-8000-0000000019b' || n)::uuid, 1, 'mcq', 'Pick', '["right","wrong"]', 'right', 1
from generate_series(1, 3) n;
-- 1: abandoned an hour ago with a right draft; 2: still running; 3: locked, past its deadline.
insert into public.exam_sessions (id, test_id, student_id, status, client_kind, order_seed, started_at, deadline, draft_answers) values
  ('00000000-0000-4000-8000-0000000019d1', '00000000-0000-4000-8000-0000000019b1', '00000000-0000-4000-8000-0000000019ab', 'active', 'web', 1, now() - interval '90 minutes', now() - interval '1 hour', '{"00000000-0000-4000-8000-0000000019c1":"right"}'),
  ('00000000-0000-4000-8000-0000000019d2', '00000000-0000-4000-8000-0000000019b2', '00000000-0000-4000-8000-0000000019ab', 'active', 'web', 1, now() - interval '10 minutes', now() + interval '20 minutes', '{}'),
  ('00000000-0000-4000-8000-0000000019d3', '00000000-0000-4000-8000-0000000019b3', '00000000-0000-4000-8000-0000000019ab', 'locked', 'web', 1, now() - interval '90 minutes', now() - interval '1 hour', '{}');
insert into public.exam_events (session_id, seq, type, server_at) values
  ('00000000-0000-4000-8000-0000000019d1', 1, 'heartbeat', now() - interval '181 days'),
  ('00000000-0000-4000-8000-0000000019d1', 2, 'heartbeat', now() - interval '179 days');
insert into public.mewmew_messages (group_id, student_id, context_key, role, content, created_at) values
  ('00000000-0000-4000-8000-0000000019a1', '00000000-0000-4000-8000-0000000019ab', 'rt', 'user', 'old', now() - interval '31 days'),
  ('00000000-0000-4000-8000-0000000019a1', '00000000-0000-4000-8000-0000000019ab', 'rt', 'user', 'kept', now() - interval '29 days');
insert into storage.objects (bucket_id, name, created_at) values
  ('exam-recordings', 'rt/old.webm', now() - interval '366 days'), ('exam-recordings', 'rt/new.webm', now() - interval '364 days');

do $$
begin
  if has_function_privilege('authenticated', 'public.run_retention()', 'execute') then
    raise exception 'FAIL a browser client can run retention';
  end if;
  raise notice 'ok   run_retention is service role only';
end $$;

set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
create temp table rt_result on commit drop as select public.run_retention() as r;
reset role;
do $$
declare
  r jsonb := (select t.r from rt_result t);
begin
  if (r ->> 'finalized')::integer < 1 or (r ->> 'events_deleted')::integer < 1 or not r -> 'old_recordings' ? 'rt/old.webm'
    or r -> 'old_recordings' ? 'rt/new.webm' then
    raise exception 'FAIL result %', r;
  end if;
  if not exists (
    select 1 from public.test_attempts a join public.exam_sessions s on s.test_id = a.test_id and s.student_id = a.student_id
    where s.id = '00000000-0000-4000-8000-0000000019d1' and a.auto_score = 100 and a.submitted_at = s.deadline and s.status = 'submitted'
  ) then
    raise exception 'FAIL the abandoned exam was not graded from its draft at its deadline';
  end if;
  raise notice 'ok   abandoned exam graded from its autosaved answers, submitted at its deadline';
  if (select array_agg(e.seq) from public.exam_events e where e.session_id = '00000000-0000-4000-8000-0000000019d1') <> array[2] then
    raise exception 'FAIL telemetry retention is not 180 days';
  end if;
  if (r ->> 'mewmew_deleted')::integer < 1 or (select array_agg(m.content) from public.mewmew_messages m where m.context_key = 'rt') <> array['kept'] then
    raise exception 'FAIL Mewmew chat retention is not 30 days';
  end if;
  raise notice 'ok   Mewmew chats over 30 days deleted, 29 days kept';
  raise notice 'ok   telemetry over 180 days deleted, 179 days kept; only recordings over a year listed';
  if (select string_agg(s.status, ',' order by s.id) from public.exam_sessions s where s.test_id::text like '00000000-0000-4000-8000-0000000019b_') <> 'submitted,active,locked' then
    raise exception 'FAIL a running or locked exam was touched';
  end if;
  raise notice 'ok   running exam untouched; a locked one waits for the teacher';
end $$;

rollback;
