-- C-25: my_test_review shows only the caller's graded, past-due attempt and never the answer key. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000004aa', 'rv-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000004ab', 'rv-student-a@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000004ac', 'rv-student-b@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000004a1', '00000000-0000-4000-8000-0000000004aa', 'RV');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000004a1', '00000000-0000-4000-8000-0000000004ab'),
  ('00000000-0000-4000-8000-0000000004a1', '00000000-0000-4000-8000-0000000004ac');
insert into public.tests (id, group_id, creator_id, title, due_date, is_published) values
  ('00000000-0000-4000-8000-0000000004b1', '00000000-0000-4000-8000-0000000004a1', '00000000-0000-4000-8000-0000000004aa', 'Quiz', now() + interval '1 day', true),
  ('00000000-0000-4000-8000-0000000004b2', '00000000-0000-4000-8000-0000000004a1', '00000000-0000-4000-8000-0000000004aa', 'Essay', now() + interval '1 day', true);
insert into public.test_questions (id, test_id, order_index, question_type, prompt, options, correct_answer, points) values
  ('00000000-0000-4000-8000-0000000004c1', '00000000-0000-4000-8000-0000000004b1', 1, 'mcq', 'She ___ here since 2020.', '["has lived","lived","lives"]', 'has lived', 2),
  ('00000000-0000-4000-8000-0000000004c2', '00000000-0000-4000-8000-0000000004b1', 2, 'short_answer', 'Past of go?', '[]', 'went', 1),
  ('00000000-0000-4000-8000-0000000004c3', '00000000-0000-4000-8000-0000000004b1', 3, 'mcq', 'I ___ him yesterday.', '["saw","have seen"]', 'saw', 1),
  ('00000000-0000-4000-8000-0000000004c4', '00000000-0000-4000-8000-0000000004b2', 1, 'essay', 'Write about Hue.', '[]', null, 1);

-- Both students take the quiz through the real RPCs; A also submits the essay test (stays 'submitted').
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000004ab","role":"authenticated"}';
select public.start_exam('00000000-0000-4000-8000-0000000004b1', 'web');
select public.submit_test('00000000-0000-4000-8000-0000000004b1',
  '{"00000000-0000-4000-8000-0000000004c1":"has lived","00000000-0000-4000-8000-0000000004c2":"  Went ","00000000-0000-4000-8000-0000000004c3":"have seen"}');
select public.start_exam('00000000-0000-4000-8000-0000000004b2', 'web');
select public.submit_test('00000000-0000-4000-8000-0000000004b2', '{"00000000-0000-4000-8000-0000000004c4":"Hue is old."}');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000004ac","role":"authenticated"}';
select public.start_exam('00000000-0000-4000-8000-0000000004b1', 'web');
select public.submit_test('00000000-0000-4000-8000-0000000004b1', '{"00000000-0000-4000-8000-0000000004c1":"lived"}');
reset role;

create temp table rv_ids on commit drop as
select t.title, a.student_id, a.id from public.test_attempts a join public.tests t on t.id = a.test_id
where t.group_id = '00000000-0000-4000-8000-0000000004a1';
grant select on rv_ids to authenticated;

-- Before the due date every call is refused, even for the owner.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000004ab","role":"authenticated"}';
do $$
begin
  perform public.my_test_review((select id from rv_ids where title = 'Quiz' and student_id = '00000000-0000-4000-8000-0000000004ab'));
  raise exception 'FAIL review before due date';
exception when insufficient_privilege then
  raise notice 'ok   refused before due date';
end $$;
reset role;

update public.tests set due_date = now() - interval '1 minute' where group_id = '00000000-0000-4000-8000-0000000004a1';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000004ab","role":"authenticated"}';
do $$
declare a uuid := (select id from rv_ids where title = 'Quiz' and student_id = '00000000-0000-4000-8000-0000000004ab');
  earned numeric; total numeric; score numeric;
begin
  if (select string_agg(coalesce(is_correct::text, 'null'), ',' order by order_index) from public.my_test_review(a)) <> 'true,true,false' then
    raise exception 'FAIL is_correct %', (select string_agg(coalesce(is_correct::text, 'null'), ',' order by order_index) from public.my_test_review(a));
  end if;
  raise notice 'ok   own graded past-due attempt: is_correct true,true,false';
  -- AC2: points of correct items / all points = auto_score from submit_test.
  select sum(q.points) filter (where r.is_correct), sum(q.points) into earned, total
  from public.my_test_review(a) r join (values ('00000000-0000-4000-8000-0000000004c1'::uuid, 2), ('00000000-0000-4000-8000-0000000004c2'::uuid, 1), ('00000000-0000-4000-8000-0000000004c3'::uuid, 1)) q(id, points) on q.id = r.question_id;
  select auto_score into score from public.test_attempts where id = a;
  if round(100 * earned / total, 2) <> score then raise exception 'FAIL is_correct % vs auto_score %', round(100 * earned / total, 2), score; end if;
  raise notice 'ok   is_correct matches auto_score %', score;
  begin
    perform public.my_test_review((select id from rv_ids where title = 'Quiz' and student_id = '00000000-0000-4000-8000-0000000004ac'));
    raise exception 'FAIL reads classmate attempt';
  exception when insufficient_privilege then
    raise notice 'ok   refused for another student''s attempt';
  end;
  begin
    perform public.my_test_review((select id from rv_ids where title = 'Essay'));
    raise exception 'FAIL reads submitted attempt';
  exception when insufficient_privilege then
    raise notice 'ok   refused while status is submitted';
  end;
end $$;
reset role;

-- Numbered as in the exam (exam_questions): questions outside a section first.
insert into public.test_sections (id, test_id, order_index, title) values
  ('00000000-0000-4000-8000-0000000004d1', '00000000-0000-4000-8000-0000000004b1', 1, 'Part 1');
update public.test_questions set section_id = '00000000-0000-4000-8000-0000000004d1' where id = '00000000-0000-4000-8000-0000000004c1';
set local role authenticated;
do $$
declare seen text := (select string_agg(right(r.question_id::text, 2), ',' order by r.n) from
  public.my_test_review((select id from rv_ids where title = 'Quiz' and student_id = '00000000-0000-4000-8000-0000000004ab'))
  with ordinality r(question_id, order_index, question_type, prompt, options, my_answer, is_correct, n));
begin
  if seen <> 'c2,c3,c1' then raise exception 'FAIL review order %', seen; end if;
  raise notice 'ok   review follows the exam order';
end $$;
reset role;

update public.tests set due_date = null where id = '00000000-0000-4000-8000-0000000004b1';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000004ab","role":"authenticated"}';
do $$
begin
  perform public.my_test_review((select id from rv_ids where title = 'Quiz' and student_id = '00000000-0000-4000-8000-0000000004ab'));
  raise exception 'FAIL review without due date';
exception when insufficient_privilege then
  raise notice 'ok   refused when due_date is null';
end $$;
reset role;

-- A student removed from the group cannot review even their own attempt (audit LOW).
update public.tests set due_date = now() - interval '1 minute' where id = '00000000-0000-4000-8000-0000000004b1';
delete from public.memberships where student_id = '00000000-0000-4000-8000-0000000004ab';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000004ab","role":"authenticated"}';
do $$
begin
  perform public.my_test_review((select id from rv_ids where title = 'Quiz' and student_id = '00000000-0000-4000-8000-0000000004ab'));
  raise exception 'FAIL removed student reviews';
exception when insufficient_privilege then
  raise notice 'ok   refused after removal from the group';
end $$;
reset role;

do $$
begin
  if exists (
    select 1 from pg_proc p, unnest(p.proargnames) n
    where p.proname = 'my_test_review' and n in ('correct_answer', 'rubric', 'points')
  ) then raise exception 'FAIL my_test_review exposes key columns'; end if;
  raise notice 'ok   no answer-key columns in the result';
end $$;

rollback;
