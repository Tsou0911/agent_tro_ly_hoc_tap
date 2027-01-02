-- Rule 12: active_test_lock() is true only between start_exam and submit for the caller. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000006aa', 'lk-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000006ab', 'lk-student-a@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000006ac', 'lk-student-b@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006aa', 'LK');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006ab'),
  ('00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006ac');
insert into public.tests (id, group_id, creator_id, title, due_date, time_limit_mins, is_published) values
  ('00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006aa', 'Timed', now() + interval '1 day', 30, true);
insert into public.test_questions (test_id, order_index, question_type, prompt, options, correct_answer) values
  ('00000000-0000-4000-8000-0000000006b1', 1, 'short_answer', 'Past of go?', '[]', 'went');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000006ab","role":"authenticated"}';
do $$
begin
  if public.active_test_lock() then raise exception 'FAIL locked before starting'; end if;
  perform public.start_exam('00000000-0000-4000-8000-0000000006b1', 'web');
  if not public.active_test_lock() then raise exception 'FAIL not locked during the test'; end if;
  raise notice 'ok   locked between start_exam and submit';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000006ac","role":"authenticated"}';
do $$
begin
  if public.active_test_lock() then raise exception 'FAIL classmate locked'; end if;
  raise notice 'ok   classmate not locked';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000006ab","role":"authenticated"}';
do $$
begin
  perform public.submit_test('00000000-0000-4000-8000-0000000006b1', '{}');
  if public.active_test_lock() then raise exception 'FAIL locked after submit'; end if;
  raise notice 'ok   unlocked after submit';
end $$;
reset role;

-- A legacy untimed start (retired begin_test) older than 3 hours no longer locks.
insert into learning_private.test_starts (test_id, student_id, started_at, deadline) values
  ('00000000-0000-4000-8000-0000000006b1', '00000000-0000-4000-8000-0000000006ac', now() - interval '4 hours', null);
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000006ac","role":"authenticated"}';
do $$
begin
  if public.active_test_lock() then raise exception 'FAIL stale untimed start locks'; end if;
  raise notice 'ok   stale untimed start does not lock';
end $$;
reset role;

-- A session locked by the violation policy keeps the lock after its deadline (it may be resumed), and hides teacher replies.
delete from learning_private.test_starts where student_id = '00000000-0000-4000-8000-0000000006ac';
insert into public.escalations (group_id, student_id, question) values
  ('00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006ac', 'Why went?');
set local role authenticated;
do $$
begin
  if not exists (select 1 from public.escalations) then raise exception 'FAIL own question hidden without an exam'; end if;
  perform public.start_exam('00000000-0000-4000-8000-0000000006b1', 'web');
  if exists (select 1 from public.escalations) then raise exception 'FAIL teacher thread readable during the exam'; end if;
end $$;
reset role;
update public.exam_sessions set status = 'locked', started_at = now() - interval '2 hours', deadline = now() - interval '1 hour'
where student_id = '00000000-0000-4000-8000-0000000006ac';
set local role authenticated;
do $$
begin
  if not public.active_test_lock() then raise exception 'FAIL locked session stops locking at its deadline'; end if;
end $$;
reset role;
update public.exam_sessions set started_at = now() - interval '25 hours' where student_id = '00000000-0000-4000-8000-0000000006ac';
set local role authenticated;
do $$
begin
  if public.active_test_lock() then raise exception 'FAIL forgotten locked session locks after a day'; end if;
  raise notice 'ok   locked session keeps the lock past its deadline, for one day';
end $$;
reset role;

rollback;
