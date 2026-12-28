-- delete_test (only a test nobody started, only its teacher) and fix_answer_key (regrades, keeps teacher_score). Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000028aa', 'fk-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000028ad', 'fk-other@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000028ab', 'fk-student-a@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000028ac', 'fk-student-b@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000028a1', '00000000-0000-4000-8000-0000000028aa', 'FK');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000028a1', '00000000-0000-4000-8000-0000000028ab'),
  ('00000000-0000-4000-8000-0000000028a1', '00000000-0000-4000-8000-0000000028ac');
insert into public.tests (id, group_id, creator_id, title, due_date, is_published) values
  ('00000000-0000-4000-8000-0000000028b1', '00000000-0000-4000-8000-0000000028a1', '00000000-0000-4000-8000-0000000028aa', 'Taken', now() + interval '1 day', true),
  ('00000000-0000-4000-8000-0000000028b2', '00000000-0000-4000-8000-0000000028a1', '00000000-0000-4000-8000-0000000028aa', 'Unused', now() + interval '1 day', true);
insert into public.test_sections (test_id, order_index, title, audio_path, max_plays) values
  ('00000000-0000-4000-8000-0000000028b1', 1, 'Shared', 'g/shared.mp3', 1),
  ('00000000-0000-4000-8000-0000000028b2', 1, 'Shared', 'g/shared.mp3', 1),
  ('00000000-0000-4000-8000-0000000028b2', 2, 'Own', 'g/own.mp3', 1);
insert into public.test_questions (id, test_id, order_index, question_type, prompt, options, correct_answer, points) values
  ('00000000-0000-4000-8000-0000000028c1', '00000000-0000-4000-8000-0000000028b1', 1, 'mcq', 'Pick', '["A","B"]', 'A', 1),
  ('00000000-0000-4000-8000-0000000028c2', '00000000-0000-4000-8000-0000000028b1', 2, 'gap_fill', '___ and ___', '[]', '["x","y"]', 1),
  ('00000000-0000-4000-8000-0000000028c3', '00000000-0000-4000-8000-0000000028b1', 3, 'essay', 'Write', '[]', null, 2);

set local role authenticated;
do $$
declare
  s1 text := '{"sub":"00000000-0000-4000-8000-0000000028ab","role":"authenticated"}';
  s2 text := '{"sub":"00000000-0000-4000-8000-0000000028ac","role":"authenticated"}';
  teacher text := '{"sub":"00000000-0000-4000-8000-0000000028aa","role":"authenticated"}';
  t1 uuid := '00000000-0000-4000-8000-0000000028b1';
  t2 uuid := '00000000-0000-4000-8000-0000000028b2';
  mcq uuid := '00000000-0000-4000-8000-0000000028c1';
  gap uuid := '00000000-0000-4000-8000-0000000028c2';
  bad record;
  changed integer; -- a statement of its own: the checks after it must see the new scores
begin
  perform set_config('request.jwt.claims', s1, true);
  perform public.start_exam(t1, 'web');
  perform public.submit_test(t1, jsonb_build_object(mcq, 'B', gap, '["x","z"]'));
  begin
    perform public.fix_answer_key(mcq, 'B');
    raise exception 'FAIL a student changed a key';
  exception when insufficient_privilege then null; end;
  begin
    perform public.delete_test(t2);
    raise exception 'FAIL a student deleted a test';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', s2, true);
  perform public.start_exam(t1, 'web');
  perform public.submit_test(t1, jsonb_build_object(mcq, 'A', gap, '["x","y"]'));

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000028ad","role":"authenticated"}', true);
  begin
    perform public.fix_answer_key(mcq, 'B');
    raise exception 'FAIL another teacher changed a key';
  exception when insufficient_privilege then null; end;
  begin
    perform public.delete_test(t2);
    raise exception 'FAIL another teacher deleted a test';
  exception when insufficient_privilege then null; end;
  raise notice 'ok   only the class teacher';

  perform set_config('request.jwt.claims', teacher, true);
  perform public.grade_attempt((select a.id from public.test_attempts a where a.test_id = t1 and a.student_id::text like '%28ac'), 77);
  changed := public.fix_answer_key(mcq, ' B ');
  if changed <> 2
    or (select a.auto_score from public.test_attempts a where a.test_id = t1 and a.student_id::text like '%28ab') <> 37.5
    or (select a.auto_score from public.test_attempts a where a.test_id = t1 and a.student_id::text like '%28ac') <> 25
    or (select a.teacher_score from public.test_attempts a where a.test_id = t1 and a.student_id::text like '%28ac') <> 77
    or (select a.status from public.test_attempts a where a.test_id = t1 and a.student_id::text like '%28ab') <> 'submitted' then
    raise exception 'FAIL regrade after an mcq key change';
  end if;
  changed := public.fix_answer_key(gap, '["x","y | z"]');
  if changed <> 1
    or (select a.auto_score from public.test_attempts a where a.test_id = t1 and a.student_id::text like '%28ab') <> 50 then
    raise exception 'FAIL regrade after a gap_fill key change';
  end if;
  raise notice 'ok   attempts regraded, teacher_score and status kept';

  for bad in select * from (values (mcq, 'C'), (mcq, ' '), (gap, '["x"]'), (gap, '["x",""]'), (gap, 'x'),
    ('00000000-0000-4000-8000-0000000028c3'::uuid, 'text')) v(question, answer) loop
    begin
      perform public.fix_answer_key(bad.question, bad.answer);
      raise exception 'FAIL accepted key %', bad.answer;
    exception when raise_exception then
      if sqlerrm like 'FAIL%' then raise; end if;
    end;
  end loop;
  raise notice 'ok   unusable keys refused';

  begin
    perform public.delete_test(t1);
    raise exception 'FAIL deleted a test with attempts';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  perform set_config('request.jwt.claims', s1, true);
  perform public.start_exam(t2, 'web');
  perform set_config('request.jwt.claims', teacher, true);
  begin
    perform public.delete_test(t2);
    raise exception 'FAIL deleted a test a student is taking';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'ok   a started or submitted test stays';
end $$;

reset role;
delete from public.exam_sessions where test_id = '00000000-0000-4000-8000-0000000028b2';
set local role authenticated;
do $$
declare audio text[] := public.delete_test('00000000-0000-4000-8000-0000000028b2');
begin
  if audio <> array['g/own.mp3']
    or exists (select 1 from public.tests t where t.id = '00000000-0000-4000-8000-0000000028b2') then
    raise exception 'FAIL delete_test on an unused test';
  end if;
  raise notice 'ok   unused test deleted, only its own audio returned';
end $$;
rollback;
