-- M7-04: save_exam_answers, use_exam_audio_play, answer_share and submit_test closing an exam session. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000008aa', 'et-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000008ab', 'et-student-a@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000008ac', 'et-student-b@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008aa', 'ET');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008ab'),
  ('00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008ac');
insert into public.tests (id, group_id, creator_id, title, due_date, time_limit_mins, is_published) values
  ('00000000-0000-4000-8000-0000000008b1', '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008aa', 'Exam', now() + interval '1 day', 30, true),
  ('00000000-0000-4000-8000-0000000008b2', '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008aa', 'Other', now() + interval '1 day', null, true);
insert into public.test_sections (id, test_id, order_index, title, passage, audio_path, max_plays) values
  ('00000000-0000-4000-8000-0000000008d1', '00000000-0000-4000-8000-0000000008b1', 1, 'Listening', null, '00000000-0000-4000-8000-0000000008a1/a.mp3', 2),
  ('00000000-0000-4000-8000-0000000008d2', '00000000-0000-4000-8000-0000000008b1', 2, 'Reading', 'Hue is old.', null, null),
  ('00000000-0000-4000-8000-0000000008d3', '00000000-0000-4000-8000-0000000008b2', 1, 'Other listening', null, '00000000-0000-4000-8000-0000000008a1/b.mp3', 1);
insert into public.test_questions (id, test_id, section_id, order_index, question_type, prompt, options, correct_answer, rubric, points) values
  ('00000000-0000-4000-8000-0000000008c1', '00000000-0000-4000-8000-0000000008b1', null, 1, 'mcq', 'Pick', '["right","wrong"]', 'right', null, 1),
  ('00000000-0000-4000-8000-0000000008c2', '00000000-0000-4000-8000-0000000008b1', '00000000-0000-4000-8000-0000000008d1', 2, 'listening', 'Who?', '["Anna","Ben"]', 'Anna', null, 1),
  ('00000000-0000-4000-8000-0000000008c3', '00000000-0000-4000-8000-0000000008b1', '00000000-0000-4000-8000-0000000008d2', 3, 'gap_fill', 'I ___ and have ___.', '[]', '["went","gone"]', null, 2),
  ('00000000-0000-4000-8000-0000000008c4', '00000000-0000-4000-8000-0000000008b1', '00000000-0000-4000-8000-0000000008d2', 4, 'speaking', 'Talk.', '[]', null, 'Fluency', 5),
  ('00000000-0000-4000-8000-0000000008c5', '00000000-0000-4000-8000-0000000008b2', null, 1, 'reading', 'City?', '[]', 'Hue', null, 1);

do $$
begin
  if learning_private.answer_share('gap_fill', '[]', '["went","gone"]', '[" Went ","x"]') <> 0.5
    or learning_private.answer_share('gap_fill', '[]', '["color | colour","gone"]', '[" Colour ","color"]') <> 0.5
    or learning_private.answer_share('short_answer', '[]', E'fall | autumn\nthe fall', ' Autumn ') <> 1
    or learning_private.answer_share('short_answer', '[]', 'fall | ', ' ') <> 0
    or learning_private.answer_share('gap_fill', '[]', '["went"]', 'not json') <> 0
    or learning_private.answer_share('gap_fill', '[]', '["5"]', '[5]') <> 0
    or learning_private.answer_share('reading', '[]', 'Hue', ' hue ') <> 1
    or learning_private.answer_share('listening', '["Anna","Ben"]', 'Anna', 'anna') <> 0
    or learning_private.answer_share('speaking', '[]', null, 'hi') is not null then
    raise exception 'FAIL answer_share differs from gradeObjectiveAttempt';
  end if;
  raise notice 'ok   answer_share: gap_fill partial, reading by text, listening by option, speaking ungraded';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000008ab","role":"authenticated"}';
do $$
declare sid uuid := (public.start_exam('00000000-0000-4000-8000-0000000008b1', 'web')).id;
begin
  perform public.save_exam_answers(sid, jsonb_build_object(
    '00000000-0000-4000-8000-0000000008C1', 'right', '00000000-0000-4000-8000-0000000008c3', '["went","gone"]',
    '00000000-0000-4000-8000-0000000008c2', 'Anna'));
  if (select s.draft_answers ->> '00000000-0000-4000-8000-0000000008c1' from public.exam_sessions s where s.id = sid) <> 'right' then
    raise exception 'FAIL draft not saved under the lowercase question id';
  end if;
  raise notice 'ok   save_exam_answers stores drafts';
  perform public.save_exam_answers(sid, '{"00000000-0000-4000-8000-0000000008c2":"Ben"}', null, '00000000-0000-4000-8000-0000000008e1', 2);
  perform public.save_exam_answers(sid, '{"00000000-0000-4000-8000-0000000008c2":"Anna","00000000-0000-4000-8000-0000000008c4":"late"}', null, '00000000-0000-4000-8000-0000000008e1', 1);
  if (select s.draft_answers ->> '00000000-0000-4000-8000-0000000008c2' from public.exam_sessions s where s.id = sid) <> 'Ben'
    or (select s.draft_answers ->> '00000000-0000-4000-8000-0000000008c4' from public.exam_sessions s where s.id = sid) is distinct from 'late' then
    raise exception 'FAIL a late autosave replaced a newer answer or was dropped';
  end if;
  perform public.save_exam_answers(sid, '{"00000000-0000-4000-8000-0000000008c2":"Anna"}', null, '00000000-0000-4000-8000-0000000008e2', 1);
  if (select s.draft_answers ->> '00000000-0000-4000-8000-0000000008c2' from public.exam_sessions s where s.id = sid) <> 'Anna' then
    raise exception 'FAIL a new page could not save';
  end if;
  raise notice 'ok   a late autosave only fills missing answers';
  begin
    perform public.save_exam_answers(sid, '{"00000000-0000-4000-8000-0000000008c5":"Hue"}');
    raise exception 'FAIL saved an answer to another test''s question';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   answer outside the test refused';
  end;
  if public.use_exam_audio_play(sid, '00000000-0000-4000-8000-0000000008d1') <> 1
    or public.use_exam_audio_play(sid, '00000000-0000-4000-8000-0000000008d1') <> 2 then
    raise exception 'FAIL play counter';
  end if;
  begin
    perform public.use_exam_audio_play(sid, '00000000-0000-4000-8000-0000000008d1');
    raise exception 'FAIL third play allowed';
  exception when sqlstate 'PT409' then
    raise notice 'ok   plays counted up to max_plays, then PT409';
  end;
  begin
    perform public.use_exam_audio_play(sid, '00000000-0000-4000-8000-0000000008d3');
    raise exception 'FAIL played another test''s audio';
  exception when insufficient_privilege then
    raise notice 'ok   section of another test refused';
  end;
  begin
    perform public.use_exam_audio_play(sid, '00000000-0000-4000-8000-0000000008d2');
    raise exception 'FAIL played a section without audio';
  exception when insufficient_privilege then
    raise notice 'ok   section without audio refused';
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000008ac","role":"authenticated"}';
do $$
declare sid uuid := (public.start_exam('00000000-0000-4000-8000-0000000008b1', 'web')).id;
begin
  perform public.save_exam_answers(sid, '{"00000000-0000-4000-8000-0000000008c3":"[\"went\",\"x\"]"}');
  if exists (select 1 from public.exam_sessions where id <> sid) then
    raise exception 'FAIL student B sees student A''s session';
  end if;
  raise notice 'ok   student B sees only own session';
end $$;
reset role;

create temp table et_ids on commit drop as
select id, student_id from public.exam_sessions where test_id = '00000000-0000-4000-8000-0000000008b1';
grant select on et_ids to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000008ac","role":"authenticated"}';
do $$
declare a_sid uuid := (select id from et_ids where student_id = '00000000-0000-4000-8000-0000000008ab');
begin
  begin
    perform public.save_exam_answers(a_sid, '{}');
    raise exception 'FAIL student B saved into A''s session';
  exception when insufficient_privilege then
    raise notice 'ok   save into another student''s session refused';
  end;
  begin
    perform public.use_exam_audio_play(a_sid, '00000000-0000-4000-8000-0000000008d1');
    raise exception 'FAIL student B used A''s plays';
  exception when insufficient_privilege then
    raise notice 'ok   audio play on another student''s session refused';
  end;
end $$;

-- Student B submits in time: submitted answers are merged over the autosaved draft.
do $$
declare attempt public.test_attempts; attempt_id uuid;
begin
  attempt_id := public.submit_test('00000000-0000-4000-8000-0000000008b1', jsonb_build_object(
    '00000000-0000-4000-8000-0000000008c1', 'right', '00000000-0000-4000-8000-0000000008c2', 'Anna',
    '00000000-0000-4000-8000-0000000008c4', 'Hue is lovely.'));
  select * into strict attempt from public.test_attempts where id = attempt_id;
  -- mcq 1 + listening 1 + gap_fill 1 of 2 blanks (1 point) = 3 of 9; speaking leaves it for the teacher.
  if attempt.auto_score <> 33.33 or attempt.status <> 'submitted'
    or attempt.answers ->> '00000000-0000-4000-8000-0000000008c3' <> '["went","x"]' then
    raise exception 'FAIL on-time submit: score %, status %, answers %', attempt.auto_score, attempt.status, attempt.answers;
  end if;
  if (select status from public.exam_sessions where student_id = '00000000-0000-4000-8000-0000000008ac') <> 'submitted' then
    raise exception 'FAIL session not closed by submit_test';
  end if;
  raise notice 'ok   submit merges drafts, grades gap_fill partially and closes the session';
  begin
    perform public.save_exam_answers((select id from et_ids where student_id = '00000000-0000-4000-8000-0000000008ac'), '{}');
    raise exception 'FAIL saved after submit';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   no autosave after submit';
  end;
end $$;
reset role;

-- Student A runs out of time: autosave and plays are refused; a late submit keeps only the drafts.
update public.exam_sessions set deadline = now() - interval '1 second' where student_id = '00000000-0000-4000-8000-0000000008ab';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000008ab","role":"authenticated"}';
do $$
declare
  a_sid uuid := (select id from et_ids where student_id = '00000000-0000-4000-8000-0000000008ab');
  attempt public.test_attempts;
begin
  begin
    perform public.save_exam_answers(a_sid, '{"00000000-0000-4000-8000-0000000008c1":"wrong"}');
    raise exception 'FAIL autosave after the deadline';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   autosave after the deadline refused';
  end;
  begin
    perform public.use_exam_audio_play(a_sid, '00000000-0000-4000-8000-0000000008d1');
    raise exception 'FAIL audio play after the deadline';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   audio play after the deadline refused';
  end;
  select * into attempt from public.test_attempts where id = public.submit_test(
    '00000000-0000-4000-8000-0000000008b1', '{"00000000-0000-4000-8000-0000000008c1":"wrong"}');
  -- Drafts only: mcq 1 + listening 1 + gap_fill 2 = 4 of 9.
  if attempt.auto_score <> 44.44 or attempt.answers ->> '00000000-0000-4000-8000-0000000008c1' <> 'right'
    or attempt.submitted_at <> (select deadline from public.exam_sessions where id = a_sid) then
    raise exception 'FAIL late submit: score %, answers %', attempt.auto_score, attempt.answers;
  end if;
  raise notice 'ok   late submit grades the autosaved answers at the deadline';
end $$;

-- M8-04 audit: the old begin_test / list_test_questions flow is closed to students; a test without a time limit runs
-- through its exam session and grades reading by text.
do $$
declare attempt public.test_attempts;
begin
  begin
    perform public.begin_test('00000000-0000-4000-8000-0000000008b2');
    raise exception 'FAIL begin_test still starts a second timer';
  exception when insufficient_privilege then
    raise notice 'ok   begin_test retired';
  end;
  begin
    perform public.list_test_questions('00000000-0000-4000-8000-0000000008b2');
    raise exception 'FAIL a student listed questions outside an exam session';
  exception when insufficient_privilege then
    raise notice 'ok   list_test_questions refused to students';
  end;
  perform public.start_exam('00000000-0000-4000-8000-0000000008b2', 'web');
  select * into attempt from public.test_attempts where id = public.submit_test(
    '00000000-0000-4000-8000-0000000008b2', '{"00000000-0000-4000-8000-0000000008c5":" hue "}');
  if attempt.auto_score <> 100 or attempt.status <> 'graded' then
    raise exception 'FAIL plain submit: score %, status %', attempt.auto_score, attempt.status;
  end if;
  raise notice 'ok   untimed test submitted through its exam session';
end $$;
reset role;

rollback;
