-- C-24: a student reads only their own tutor_messages; classmates, the teacher and authenticated writes get nothing. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000003aa', 'tm-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000003ab', 'tm-student-a@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000003ac', 'tm-student-b@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-0000000003aa', 'TM');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-0000000003ab'),
  ('00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-0000000003ac');

set local role service_role;
insert into public.tutor_messages (group_id, student_id, role, content, response_type) values
  ('00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-0000000003ab', 'user', 'A hỏi', null),
  ('00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-0000000003ab', 'assistant', 'đáp án câu 3 là B', 'answer'),
  ('00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-0000000003ac', 'user', 'B hỏi', null);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000003ab","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.tutor_messages) <> 2 then raise exception 'FAIL student A sees % rows', (select count(*) from public.tutor_messages); end if;
  if exists (select 1 from public.tutor_messages where content = 'B hỏi') then raise exception 'FAIL A reads B'; end if;
  raise notice 'ok   student A reads only own 2 rows';
  begin
    insert into public.tutor_messages (group_id, student_id, role, content)
    values ('00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-0000000003ab', 'assistant', 'fake');
    raise exception 'FAIL student can insert';
  exception when insufficient_privilege then
    raise notice 'ok   student cannot insert';
  end;
  begin
    delete from public.tutor_messages;
    raise exception 'FAIL student can delete';
  exception when insufficient_privilege then
    raise notice 'ok   student cannot delete';
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000003aa","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.tutor_messages) <> 0 then raise exception 'FAIL teacher reads chat'; end if;
  raise notice 'ok   teacher reads 0 rows';
end $$;
reset role;

delete from public.memberships where student_id = '00000000-0000-4000-8000-0000000003ab';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000003ab","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.tutor_messages) <> 0 then raise exception 'FAIL removed student still reads'; end if;
  raise notice 'ok   removed student reads 0 rows';
end $$;
reset role;

rollback;
