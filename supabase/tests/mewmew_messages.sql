-- M9-02a: a student reads only their own mewmew_messages, never during an exam; classmates, the teacher, removed students
-- and authenticated writes get nothing. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000020aa', 'mw-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000020ab', 'mw-student-a@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000020ac', 'mw-student-b@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020aa', 'MW');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020ab'),
  ('00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020ac');
insert into public.tests (id, group_id, creator_id, title, time_limit_mins, is_published, lockdown) values
  ('00000000-0000-4000-8000-0000000020b1', '00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020aa', 'T', 30, true, 'off');

set local role service_role;
insert into public.mewmew_messages (group_id, student_id, context_key, role, content, response_type) values
  ('00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020ab', 'review:a:1', 'user', 'A hỏi', null),
  ('00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020ab', 'review:a:1', 'assistant', 'Mewmew trả lời', 'answer'),
  ('00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020ac', 'review:b:1', 'user', 'B hỏi', null);
insert into public.activity_events (group_id, student_id, event_type) values
  ('00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020ab', 'mewmew_question');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000020ab","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.mewmew_messages) <> 2 then raise exception 'FAIL student A sees % rows', (select count(*) from public.mewmew_messages); end if;
  if exists (select 1 from public.mewmew_messages where content = 'B hỏi') then raise exception 'FAIL A reads B'; end if;
  raise notice 'ok   student A reads only own 2 rows';
  begin
    insert into public.mewmew_messages (group_id, student_id, context_key, role, content)
    values ('00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020ab', 'x', 'assistant', 'fake');
    raise exception 'FAIL student can insert';
  exception when insufficient_privilege then
    raise notice 'ok   student cannot insert';
  end;
  begin
    update public.mewmew_messages set content = 'fake';
    raise exception 'FAIL student can update';
  exception when insufficient_privilege then
    raise notice 'ok   student cannot update';
  end;
  begin
    delete from public.mewmew_messages;
    raise exception 'FAIL student can delete';
  exception when insufficient_privilege then
    raise notice 'ok   student cannot delete';
  end;
end $$;
reset role;

-- An unproctored test (lockdown off) locks the history too, while active and while locked.
insert into public.exam_sessions (id, test_id, student_id, status, client_kind, order_seed, started_at, deadline) values
  ('00000000-0000-4000-8000-0000000020d1', '00000000-0000-4000-8000-0000000020b1', '00000000-0000-4000-8000-0000000020ab', 'active', 'web', 1, now(), now() + interval '30 minutes');
set local role authenticated;
do $$
begin
  if (select count(*) from public.mewmew_messages) <> 0 then raise exception 'FAIL history readable during an exam'; end if;
  raise notice 'ok   0 rows during an active exam';
end $$;
reset role;
update public.exam_sessions set status = 'locked' where id = '00000000-0000-4000-8000-0000000020d1';
set local role authenticated;
do $$
begin
  if (select count(*) from public.mewmew_messages) <> 0 then raise exception 'FAIL history readable in a locked exam'; end if;
  raise notice 'ok   0 rows in a locked exam';
end $$;
reset role;
update public.exam_sessions set status = 'submitted' where id = '00000000-0000-4000-8000-0000000020d1';
set local role authenticated;
do $$
begin
  if (select count(*) from public.mewmew_messages) <> 2 then raise exception 'FAIL history did not come back after the exam'; end if;
  raise notice 'ok   history is back after submitting';
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000020aa","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.mewmew_messages) <> 0 then raise exception 'FAIL teacher reads chat'; end if;
  raise notice 'ok   teacher reads 0 rows';
end $$;
reset role;

delete from public.memberships where student_id = '00000000-0000-4000-8000-0000000020ab';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000020ab","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.mewmew_messages) <> 0 then raise exception 'FAIL removed student still reads'; end if;
  raise notice 'ok   removed student reads 0 rows';
end $$;
reset role;

rollback;
