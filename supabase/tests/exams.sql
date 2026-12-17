-- M7-01/M7-02: start_exam + exam_questions (seeded order, no answer key), exam RLS and active_test_lock. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000007aa', 'ex-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000007ab', 'ex-student-a@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000007ac', 'ex-student-b@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000007ad', 'ex-outsider@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007aa', 'EX');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007ab'),
  ('00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007ac');
insert into public.tests (id, group_id, creator_id, title, due_date, time_limit_mins, is_published, shuffle_questions, shuffle_options) values
  ('00000000-0000-4000-8000-0000000007b1', '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007aa', 'Exam', now() + interval '1 day', 30, true, true, true),
  ('00000000-0000-4000-8000-0000000007b2', '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007aa', 'Past', now() - interval '1 minute', null, true, false, false);
insert into public.test_sections (id, test_id, order_index, title, passage, audio_path, max_plays) values
  ('00000000-0000-4000-8000-0000000007d1', '00000000-0000-4000-8000-0000000007b1', 1, 'Reading', 'Hue is an old city.', '00000000-0000-4000-8000-0000000007a1/a.mp3', 2);
insert into public.test_questions (id, test_id, section_id, order_index, question_type, prompt, options, correct_answer, rubric) values
  ('00000000-0000-4000-8000-0000000007c1', '00000000-0000-4000-8000-0000000007b1', null, 1, 'mcq', 'She ___ here since 2020.', '["has lived","lived","lives","đã sống"]', 'has lived', null),
  ('00000000-0000-4000-8000-0000000007c2', '00000000-0000-4000-8000-0000000007b1', null, 2, 'short_answer', 'Past of go?', '[]', 'went', null),
  ('00000000-0000-4000-8000-0000000007c3', '00000000-0000-4000-8000-0000000007b1', null, 3, 'gap_fill', 'I ___ home and have ___ out.', '[]', '["went","gone"]', null),
  ('00000000-0000-4000-8000-0000000007c4', '00000000-0000-4000-8000-0000000007b1', '00000000-0000-4000-8000-0000000007d1', 4, 'reading', 'Which city is old?', '["Hue","Hanoi"]', 'Hue', null),
  ('00000000-0000-4000-8000-0000000007c5', '00000000-0000-4000-8000-0000000007b1', '00000000-0000-4000-8000-0000000007d1', 5, 'speaking', 'Talk about Hue.', '[]', null, 'Fluency'),
  ('00000000-0000-4000-8000-0000000007c6', '00000000-0000-4000-8000-0000000007b2', null, 1, 'short_answer', 'Past of see?', '[]', 'saw', null);

do $$
begin
  begin
    insert into public.test_questions (test_id, section_id, order_index, question_type, prompt, correct_answer) values
      ('00000000-0000-4000-8000-0000000007b2', '00000000-0000-4000-8000-0000000007d1', 2, 'reading', 'x', 'x');
    raise exception 'FAIL question placed in another test''s section';
  exception when foreign_key_violation then
    raise notice 'ok   section must belong to the same test';
  end;
  begin
    insert into public.test_questions (test_id, order_index, question_type, prompt, correct_answer) values
      ('00000000-0000-4000-8000-0000000007b2', 2, 'speaking', 'x', 'x');
    raise exception 'FAIL speaking question with an answer key';
  exception when check_violation then
    raise notice 'ok   speaking has no answer key';
  end;
  -- Same fixed vector as src/lib/exam/shuffle.test.ts (seed 42).
  if (select string_agg(right(id, 2), ',' order by md5('42:' || id) collate "C") from unnest(array[
    '00000000-0000-4000-8000-0000000007c1', '00000000-0000-4000-8000-0000000007c2', '00000000-0000-4000-8000-0000000007c3'
  ]) id) <> 'c3,c1,c2' then
    raise exception 'FAIL md5 order vector differs from the TS one';
  end if;
  raise notice 'ok   md5 order vector matches TS';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000007ad","role":"authenticated"}';
do $$
begin
  perform public.start_exam('00000000-0000-4000-8000-0000000007b1', 'web');
  raise exception 'FAIL non-member started an exam';
exception when insufficient_privilege then
  raise notice 'ok   non-member refused';
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000007ab","role":"authenticated"}';
do $$
declare s1 public.exam_sessions; s2 public.exam_sessions;
begin
  if public.active_test_lock() then raise exception 'FAIL locked before start'; end if;
  select * into s1 from public.start_exam('00000000-0000-4000-8000-0000000007b1', 'web');
  select * into s2 from public.start_exam('00000000-0000-4000-8000-0000000007b1', 'seb');
  if s1.id <> s2.id or s1.order_seed <> s2.order_seed or s2.client_kind <> 'web' or s1.status <> 'active' then
    raise exception 'FAIL start_exam is not idempotent';
  end if;
  if s1.deadline <> s1.started_at + interval '30 minutes' or s1.order_seed not between 0 and 9007199254740991 then
    raise exception 'FAIL deadline % or seed %', s1.deadline, s1.order_seed;
  end if;
  raise notice 'ok   start_exam creates then returns the same session';
  if not public.active_test_lock() then raise exception 'FAIL active session does not lock'; end if;
  raise notice 'ok   active exam session sets active_test_lock';
  if (select count(*) from public.exam_sessions) <> 1 then raise exception 'FAIL student does not see own session'; end if;
  if exists (select 1 from public.test_sections) or exists (select 1 from public.test_questions) then
    raise exception 'FAIL student reads sections or questions directly';
  end if;
  raise notice 'ok   student sees own session, no section or question rows';
  begin
    update public.exam_sessions set status = 'submitted';
    raise exception 'FAIL student updates a session';
  exception when insufficient_privilege then
    raise notice 'ok   student cannot write exam_sessions';
  end;
  begin
    insert into public.exam_audio_plays (session_id, section_id, plays_used) values (s1.id, '00000000-0000-4000-8000-0000000007d1', 0);
    raise exception 'FAIL student writes audio plays';
  exception when insufficient_privilege then
    raise notice 'ok   student cannot write exam_audio_plays';
  end;
  begin
    perform public.start_exam('00000000-0000-4000-8000-0000000007b2', 'web');
    raise exception 'FAIL started a past-due test';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   past-due test refused';
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000007ac","role":"authenticated"}';
do $$
begin
  if public.active_test_lock() then raise exception 'FAIL classmate locked'; end if;
  perform public.start_exam('00000000-0000-4000-8000-0000000007b1', 'web');
  raise notice 'ok   classmate not locked by another session';
end $$;
reset role;

-- Fixed seeds so the order can be compared with src/lib/exam/shuffle.test.ts.
update public.exam_sessions set order_seed = 42 where student_id = '00000000-0000-4000-8000-0000000007ab';
update public.exam_sessions set order_seed = 7 where student_id = '00000000-0000-4000-8000-0000000007ac';
create temp table ex_ids on commit drop as
select id, student_id from public.exam_sessions where test_id = '00000000-0000-4000-8000-0000000007b1';
grant select on ex_ids to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000007ab","role":"authenticated"}';
do $$
declare sid uuid := (select id from ex_ids where student_id = '00000000-0000-4000-8000-0000000007ab');
  got text;
begin
  got := (select string_agg(right(q.id::text, 2), ',' order by q.display_order) from public.exam_questions(sid) q);
  if got <> 'c3,c1,c2,c5,c4' then raise exception 'FAIL seed 42 order %', got; end if;
  if (select q.options from public.exam_questions(sid) q where right(q.id::text, 2) = 'c1')
    <> '["lives","has lived","lived","đã sống"]'::jsonb then
    raise exception 'FAIL seed 42 options';
  end if;
  raise notice 'ok   seed 42 order and options match TS vectors';
  if (select q.passage from public.exam_questions(sid) q where right(q.id::text, 2) = 'c4') <> 'Hue is an old city.' then
    raise exception 'FAIL reading passage missing';
  end if;
  if exists (
    select 1 from public.exam_questions(sid) q
    where concat_ws(' ', q.prompt, q.options::text, q.passage, q.section_title) ~ '(went|gone|Fluency|mp3)'
  ) then
    raise exception 'FAIL exam_questions leaks an answer key, rubric or audio path';
  end if;
  raise notice 'ok   no answer key, rubric or audio path in the rows';
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000007ac","role":"authenticated"}';
do $$
declare got text;
begin
  got := (select string_agg(right(q.id::text, 2), ',' order by q.display_order)
    from public.exam_questions((select id from ex_ids where student_id = '00000000-0000-4000-8000-0000000007ac')) q);
  if got <> 'c3,c1,c2,c4,c5' then raise exception 'FAIL seed 7 order %', got; end if;
  raise notice 'ok   seed 7 order matches TS vector';
  begin
    perform public.exam_questions((select id from ex_ids where student_id = '00000000-0000-4000-8000-0000000007ab'));
    raise exception 'FAIL classmate reads another session';
  exception when insufficient_privilege then
    raise notice 'ok   classmate session refused';
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000007aa","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.exam_sessions) <> 2 or (select count(*) from public.test_sections) <> 1 then
    raise exception 'FAIL teacher cannot read sessions or sections';
  end if;
  raise notice 'ok   teacher reads the group''s sessions and sections';
end $$;
reset role;

-- Without shuffle the teacher order and options come back unchanged.
update public.tests set shuffle_questions = false, shuffle_options = false where id = '00000000-0000-4000-8000-0000000007b1';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000007ab","role":"authenticated"}';
do $$
declare sid uuid := (select id from ex_ids where student_id = '00000000-0000-4000-8000-0000000007ab');
begin
  if (select string_agg(right(q.id::text, 2), ',' order by q.display_order) from public.exam_questions(sid) q) <> 'c1,c2,c3,c4,c5'
    or (select q.options from public.exam_questions(sid) q where right(q.id::text, 2) = 'c1') <> '["has lived","lived","lives","đã sống"]'::jsonb then
    raise exception 'FAIL unshuffled order';
  end if;
  raise notice 'ok   no shuffle keeps teacher order';
end $$;
reset role;

-- Submitted / locked sessions and removed students.
update public.exam_sessions set status = 'submitted' where student_id = '00000000-0000-4000-8000-0000000007ab';
update public.exam_sessions set status = 'locked' where student_id = '00000000-0000-4000-8000-0000000007ac';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000007ab","role":"authenticated"}';
do $$
begin
  if public.active_test_lock() then raise exception 'FAIL submitted session still locks'; end if;
  begin
    perform public.start_exam('00000000-0000-4000-8000-0000000007b1', 'web');
    raise exception 'FAIL restarted a submitted exam';
  exception when unique_violation then
    raise notice 'ok   submitted session cannot restart and does not lock';
  end;
  begin
    perform public.exam_questions((select id from ex_ids where student_id = '00000000-0000-4000-8000-0000000007ab'));
    raise exception 'FAIL questions after submit';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   no questions after submit';
  end;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000007ac","role":"authenticated"}';
do $$
begin
  if not public.active_test_lock() then raise exception 'FAIL locked session does not lock AI'; end if;
  raise notice 'ok   locked session still locks AI';
end $$;
reset role;

delete from public.memberships where student_id = '00000000-0000-4000-8000-0000000007ac';
update public.exam_sessions set status = 'active' where student_id = '00000000-0000-4000-8000-0000000007ac';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000007ac","role":"authenticated"}';
do $$
begin
  perform public.exam_questions((select id from ex_ids where student_id = '00000000-0000-4000-8000-0000000007ac'));
  raise exception 'FAIL removed student reads questions';
exception when insufficient_privilege then
  raise notice 'ok   removed student refused';
end $$;
reset role;

do $$
begin
  if exists (
    select 1 from pg_proc p, unnest(p.proargnames) n
    where p.proname in ('exam_questions', 'start_exam') and n in ('correct_answer', 'rubric', 'audio_path')
  ) then raise exception 'FAIL exam RPC exposes key columns'; end if;
  raise notice 'ok   no answer-key columns in exam RPC results';
end $$;

rollback;
