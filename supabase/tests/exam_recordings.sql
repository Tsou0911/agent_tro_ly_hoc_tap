-- M7-05: save_exam_recording (checks, recording path, transcript merged into the draft), the exam-recordings bucket and
-- its teacher-only read policy. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000009aa', 'er-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000009ab', 'er-student-a@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000009ac', 'er-student-b@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000009a1', '00000000-0000-4000-8000-0000000009aa', 'ER');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000009a1', '00000000-0000-4000-8000-0000000009ab'),
  ('00000000-0000-4000-8000-0000000009a1', '00000000-0000-4000-8000-0000000009ac');
insert into public.tests (id, group_id, creator_id, title, due_date, time_limit_mins, is_published) values
  ('00000000-0000-4000-8000-0000000009b1', '00000000-0000-4000-8000-0000000009a1', '00000000-0000-4000-8000-0000000009aa', 'Speak', now() + interval '1 day', 30, true),
  ('00000000-0000-4000-8000-0000000009b2', '00000000-0000-4000-8000-0000000009a1', '00000000-0000-4000-8000-0000000009aa', 'Other', now() + interval '1 day', 30, true);
insert into public.test_questions (id, test_id, order_index, question_type, prompt, options, correct_answer, rubric, points) values
  ('00000000-0000-4000-8000-0000000009c1', '00000000-0000-4000-8000-0000000009b1', 1, 'mcq', 'Pick', '["right","wrong"]', 'right', null, 1),
  ('00000000-0000-4000-8000-0000000009c2', '00000000-0000-4000-8000-0000000009b1', 2, 'speaking', 'Talk.', '[]', null, 'Fluency', 5),
  ('00000000-0000-4000-8000-0000000009c3', '00000000-0000-4000-8000-0000000009b2', 1, 'speaking', 'Talk more.', '[]', null, 'Fluency', 5);

do $$
begin
  if not exists (select 1 from storage.buckets where id = 'exam-recordings' and not public and file_size_limit = 10 * 1024 * 1024
    and allowed_mime_types @> array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg']) then
    raise exception 'FAIL exam-recordings bucket missing or public';
  end if;
  raise notice 'ok   private exam-recordings bucket, 10 MiB, recorder audio types';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000009ab","role":"authenticated"}';
do $$
declare
  sid uuid := (public.start_exam('00000000-0000-4000-8000-0000000009b1', 'web')).id;
  got text;
  student text := current_setting('request.jwt.claims');
begin
  perform public.save_exam_answers(sid, '{"00000000-0000-4000-8000-0000000009c1":"right"}');
  got := public.save_exam_recording(sid, '00000000-0000-4000-8000-0000000009c2', 'webm');
  if got <> '00000000-0000-4000-8000-0000000009a1/' || sid || '/00000000-0000-4000-8000-0000000009c2.webm'
    or (select recordings ->> '00000000-0000-4000-8000-0000000009c2' from public.exam_sessions where id = sid) <> got
    or (select draft_answers from public.exam_sessions where id = sid) <> '{"00000000-0000-4000-8000-0000000009c1":"right"}' then
    raise exception 'FAIL recording path %', got;
  end if;
  raise notice 'ok   save_exam_recording records <group>/<session>/<question>.<ext> and leaves the draft alone';
  begin
    perform public.save_exam_recording(sid, '00000000-0000-4000-8000-0000000009c2', 'webm', 'Not from the server.');
    raise exception 'FAIL a student sent a transcript directly';
  exception when insufficient_privilege then
    raise notice 'ok   only the server sends a transcript';
  end;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform public.save_exam_recording(sid, '00000000-0000-4000-8000-0000000009c2', 'webm', 'I live in Hue.', '00000000-0000-4000-8000-0000000009ab');
  perform set_config('request.jwt.claims', student, true);
  if (select draft_answers from public.exam_sessions where id = sid)
    <> '{"00000000-0000-4000-8000-0000000009c1":"right","00000000-0000-4000-8000-0000000009c2":"I live in Hue."}' then
    raise exception 'FAIL transcript not merged into the draft';
  end if;
  raise notice 'ok   transcript merged into the draft, other answers kept';
  begin
    perform public.save_exam_recording(sid, '00000000-0000-4000-8000-0000000009c1', 'webm');
    raise exception 'FAIL recording for an mcq question';
  exception when insufficient_privilege then
    raise notice 'ok   non-speaking question refused';
  end;
  begin
    perform public.save_exam_recording(sid, '00000000-0000-4000-8000-0000000009c3', 'webm');
    raise exception 'FAIL recording for another test''s question';
  exception when insufficient_privilege then
    raise notice 'ok   question of another test refused';
  end;
  begin
    perform public.save_exam_recording(sid, '00000000-0000-4000-8000-0000000009c2', 'html');
    raise exception 'FAIL unknown extension accepted';
  exception when insufficient_privilege then
    raise notice 'ok   unknown extension refused';
  end;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  begin
    perform public.save_exam_recording(sid, '00000000-0000-4000-8000-0000000009c2', 'webm', repeat('x', 10001), '00000000-0000-4000-8000-0000000009ab');
    raise exception 'FAIL transcript over 10000 characters accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   transcript checked like save_exam_answers';
  end;
end $$;
reset role;

create temp table er_ids on commit drop as
select id, student_id from public.exam_sessions where test_id = '00000000-0000-4000-8000-0000000009b1';
grant select on er_ids to authenticated;
insert into storage.objects (bucket_id, name)
select 'exam-recordings', recordings ->> '00000000-0000-4000-8000-0000000009c2' from public.exam_sessions
where test_id = '00000000-0000-4000-8000-0000000009b1';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000009ac","role":"authenticated"}';
do $$
begin
  begin
    perform public.save_exam_recording((select id from er_ids where student_id = '00000000-0000-4000-8000-0000000009ab'),
      '00000000-0000-4000-8000-0000000009c2', 'webm');
    raise exception 'FAIL student B recorded into A''s session';
  exception when insufficient_privilege then
    raise notice 'ok   another student''s session refused';
  end;
  begin
    perform public.save_exam_recording(gen_random_uuid(), '00000000-0000-4000-8000-0000000009c2', 'webm');
    raise exception 'FAIL unknown session accepted';
  exception when insufficient_privilege then
    raise notice 'ok   unknown session refused';
  end;
end $$;

-- Students read no recording, not even their own; only the group teacher does (signed URLs on the grading page).
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000009ab","role":"authenticated"}';
do $$
begin
  if exists (select 1 from storage.objects where bucket_id = 'exam-recordings') then
    raise exception 'FAIL student reads exam recordings';
  end if;
  begin
    insert into storage.objects (bucket_id, name) values ('exam-recordings', '00000000-0000-4000-8000-0000000009a1/x/y.webm');
    raise exception 'FAIL student uploads into exam-recordings';
  exception when insufficient_privilege then
    raise notice 'ok   student cannot read or upload exam recordings';
  end;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000009aa","role":"authenticated"}';
do $$
begin
  if (select count(*) from storage.objects where bucket_id = 'exam-recordings') <> 1 then
    raise exception 'FAIL group teacher cannot read the recording';
  end if;
  raise notice 'ok   group teacher reads the recording';
end $$;
reset role;

-- After the deadline nothing is recorded; submit_test grades the merged draft (the transcript is the speaking answer).
update public.exam_sessions set deadline = now() - interval '1 second' where test_id = '00000000-0000-4000-8000-0000000009b1';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000009ab","role":"authenticated"}';
do $$
declare
  sid uuid := (select id from er_ids where student_id = '00000000-0000-4000-8000-0000000009ab');
  attempt public.test_attempts;
begin
  begin
    perform public.save_exam_recording(sid, '00000000-0000-4000-8000-0000000009c2', 'webm');
    raise exception 'FAIL recording after the deadline';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   recording after the deadline refused';
  end;
  select * into attempt from public.test_attempts where id = public.submit_test('00000000-0000-4000-8000-0000000009b1', '{}');
  if attempt.answers ->> '00000000-0000-4000-8000-0000000009c2' <> 'I live in Hue.' or attempt.status <> 'submitted' then
    raise exception 'FAIL submit lost the transcript: %', attempt.answers;
  end if;
  raise notice 'ok   submit_test keeps the transcript as the speaking answer';
end $$;
reset role;

rollback;
