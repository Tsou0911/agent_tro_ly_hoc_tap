-- M8-05 + M8-10: integrity_reports visibility (teacher of the group only, server writes) and resume_exam. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000018aa', 'ir-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000018af', 'ir-teacher-b@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000018ab', 'ir-student@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000018a1', '00000000-0000-4000-8000-0000000018aa', 'IR');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000018a1', '00000000-0000-4000-8000-0000000018ab');
insert into public.tests (id, group_id, creator_id, title, due_date, time_limit_mins, is_published, lockdown, violation_policy, max_violations) values
  ('00000000-0000-4000-8000-0000000018b1', '00000000-0000-4000-8000-0000000018a1', '00000000-0000-4000-8000-0000000018aa', 'Time left', null, 30, true, 'web', 'lock', 1),
  ('00000000-0000-4000-8000-0000000018b2', '00000000-0000-4000-8000-0000000018a1', '00000000-0000-4000-8000-0000000018aa', 'Past due', now() - interval '1 hour', 30, true, 'web', 'lock', 1);
insert into public.test_questions (id, test_id, order_index, question_type, prompt, options, correct_answer, points) values
  ('00000000-0000-4000-8000-0000000018c1', '00000000-0000-4000-8000-0000000018b1', 1, 'mcq', 'Pick', '["right","wrong"]', 'right', 1),
  ('00000000-0000-4000-8000-0000000018c2', '00000000-0000-4000-8000-0000000018b2', 1, 'mcq', 'Pick', '["right","wrong"]', 'right', 1);
-- Both locked two hours ago, ten minutes into the exam.
insert into public.exam_sessions (id, test_id, student_id, status, client_kind, order_seed, started_at, deadline, violations, draft_answers) values
  ('00000000-0000-4000-8000-0000000018d1', '00000000-0000-4000-8000-0000000018b1', '00000000-0000-4000-8000-0000000018ab', 'locked', 'web', 1,
   now() - interval '130 minutes', now() - interval '100 minutes', 1, '{}'),
  ('00000000-0000-4000-8000-0000000018d2', '00000000-0000-4000-8000-0000000018b2', '00000000-0000-4000-8000-0000000018ab', 'locked', 'web', 1,
   now() - interval '130 minutes', now() - interval '100 minutes', 1, '{"00000000-0000-4000-8000-0000000018c2":"right"}');
insert into public.exam_events (session_id, seq, type, server_at) values
  ('00000000-0000-4000-8000-0000000018d1', 1, 'blur', now() - interval '2 hours'),
  ('00000000-0000-4000-8000-0000000018d2', 1, 'blur', now() - interval '2 hours');

set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
insert into public.integrity_reports (session_id, score, level) values ('00000000-0000-4000-8000-0000000018d1', 4, 'low');
do $$
begin
  if (select count(*) from public.exam_events where session_id = '00000000-0000-4000-8000-0000000018d1') <> 1 then
    raise exception 'FAIL the server cannot read telemetry';
  end if;
  raise notice 'ok   the server writes reports and reads telemetry';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000018ab","role":"authenticated"}';
do $$
begin
  if exists (select 1 from public.integrity_reports) then raise exception 'FAIL a student reads a risk score'; end if;
  raise notice 'ok   students never see a report';
  begin
    update public.integrity_reports set teacher_decision = 'cleared';
    raise exception 'FAIL a browser client writes a decision';
  exception when insufficient_privilege then
    raise notice 'ok   no direct write from the browser';
  end;
  begin
    perform public.resume_exam('00000000-0000-4000-8000-0000000018d1');
    raise exception 'FAIL a student reopened their own locked exam';
  exception when insufficient_privilege then
    raise notice 'ok   resume_exam refused to the student';
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000018af","role":"authenticated"}';
do $$
begin
  if exists (select 1 from public.integrity_reports) then raise exception 'FAIL another teacher reads the report'; end if;
  begin
    perform public.resume_exam('00000000-0000-4000-8000-0000000018d1');
    raise exception 'FAIL another teacher reopened the exam';
  exception when insufficient_privilege then
    raise notice 'ok   another teacher neither reads the report nor reopens the exam';
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000018aa","role":"authenticated"}';
do $$
declare
  s public.exam_sessions;
begin
  if (select count(*) from public.integrity_reports) <> 1 then raise exception 'FAIL the teacher does not see the report'; end if;
  if public.resume_exam('00000000-0000-4000-8000-0000000018d1') <> 'active' then raise exception 'FAIL not reopened'; end if;
  select * into s from public.exam_sessions where id = '00000000-0000-4000-8000-0000000018d1';
  -- 20 of 30 minutes were left when it was locked.
  if s.status <> 'active' or s.deadline - clock_timestamp() not between interval '19 minutes' and interval '20 minutes'
    or s.violations <> 1 or s.unlocked_by <> '00000000-0000-4000-8000-0000000018aa' or s.unlocked_at is null then
    raise exception 'FAIL reopened session: %', s;
  end if;
  raise notice 'ok   reopened with the time left when it was locked; who and when are kept';
  begin
    perform public.resume_exam('00000000-0000-4000-8000-0000000018d1');
    raise exception 'FAIL reopened an active exam (more time each call)';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   only a locked exam can be reopened';
  end;
  if public.resume_exam('00000000-0000-4000-8000-0000000018d2') <> 'submitted' then
    raise exception 'FAIL reopened past the due date';
  end if;
  if (select auto_score from public.test_attempts where test_id = '00000000-0000-4000-8000-0000000018b2') is distinct from 100
    or (select status from public.exam_sessions where id = '00000000-0000-4000-8000-0000000018d2') <> 'submitted' then
    raise exception 'FAIL a locked exam past its due date was not graded from the drafts';
  end if;
  raise notice 'ok   past the due date: graded from the autosaved answers';
end $$;
reset role;

rollback;
