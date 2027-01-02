-- AUD-04: save_self_learn_attempt is for the server only and saves an attempt with all its responses or nothing. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000f0a', 'submit-student@example.test', '{"role":"student"}');
insert into public.exercise_sets (id, slug, language, level_system, display_level, skill, title_vi, status, author_id, reviewed_by) values
  ('00000000-0000-4000-8000-000000000f01', 'aud-04-set', 'en-US', 'CEFR', 'A1', 'grammar', 'Bộ đề', 'verified', gen_random_uuid(), gen_random_uuid());
insert into public.questions (id, slug, exercise_set_id, language, level_system, display_level, question_type, prompt_vi, status, author_id, reviewed_by) values
  ('00000000-0000-4000-8000-000000000f11', 'aud-04-q1', '00000000-0000-4000-8000-000000000f01', 'en-US', 'CEFR', 'A1', 'mcq', 'Câu 1', 'verified', gen_random_uuid(), gen_random_uuid()),
  ('00000000-0000-4000-8000-000000000f12', 'aud-04-q2', '00000000-0000-4000-8000-000000000f01', 'en-US', 'CEFR', 'A1', 'sentence_ordering', 'Câu 2', 'verified', gen_random_uuid(), gen_random_uuid());

-- Saves two responses; p_second overrides fields of the second one.
create function pg_temp.save(p_second jsonb default '{}', p_total integer default 2, p_id uuid default null,
  p_student uuid default '00000000-0000-4000-8000-000000000f0a') returns uuid language sql as $$
  select public.save_self_learn_attempt(p_student, '00000000-0000-4000-8000-000000000f01', 50, 1, p_total, jsonb_build_array(
    '{"question_id":"00000000-0000-4000-8000-000000000f11","question_version":1,"submitted_answer":"a","grade_status":"correct","score_ratio":1,"graded_snapshot":{"accepted_answers":["a"]}}'::jsonb,
    '{"question_id":"00000000-0000-4000-8000-000000000f12","question_version":3,"submitted_answer":[],"grade_status":"incorrect","score_ratio":0,"graded_snapshot":{}}'::jsonb || p_second), p_id)
$$;

set local role service_role;
do $$
declare
  saved uuid := pg_temp.save();
  bad record;
begin
  if (select (score, correct_count, total_count, domain)::text from public.exercise_attempts where id = saved) is distinct from '(50.00,1,2,self_learning)' then
    raise exception 'FAIL attempt row';
  end if;
  if (select string_agg(concat_ws(' ', submitted_answer, question_version, grade_status, student_id = '00000000-0000-4000-8000-000000000f0a'), ', ' order by question_version)
      from public.exercise_responses where attempt_id = saved) is distinct from '"a" 1 correct t, [] 3 incorrect t' then
    raise exception 'FAIL response rows';
  end if;
  raise notice 'ok   the server saves the attempt with every response';

  for bad in select * from (values
    ('unknown status', '{"grade_status":"maybe"}'::jsonb, 2),
    ('ratio over 1', '{"score_ratio":2}', 2),
    ('missing question', '{"question_id":"00000000-0000-4000-8000-000000000fff"}', 2),
    ('repeated question', '{"question_id":"00000000-0000-4000-8000-000000000f11"}', 2),
    ('no answer', '{"submitted_answer":null}', 2),
    ('wrong total', '{}', 3)) as t(label, second, total)
  loop
    begin
      perform pg_temp.save(bad.second, bad.total);
      raise exception 'FAIL accepted: %', bad.label;
    exception when integrity_constraint_violation or invalid_parameter_value then null;
    end;
  end loop;
  begin
    perform public.save_self_learn_attempt('00000000-0000-4000-8000-000000000f0a', '00000000-0000-4000-8000-000000000f01', 0, 0, 0, null);
    raise exception 'FAIL accepted without responses';
  exception when invalid_parameter_value then null;
  end;
  if (select count(*) from public.exercise_attempts where student_id = '00000000-0000-4000-8000-000000000f0a') <> 1 or (select count(*) from public.exercise_responses where student_id = '00000000-0000-4000-8000-000000000f0a') <> 2 then
    raise exception 'FAIL a refused save left rows';
  end if;
  raise notice 'ok   a bad response row leaves neither attempt nor responses';

  perform pg_temp.save(p_id => '00000000-0000-4000-8000-000000000fa1');
  if pg_temp.save(p_id => '00000000-0000-4000-8000-000000000fa1') <> '00000000-0000-4000-8000-000000000fa1' then
    raise exception 'FAIL the resend returned another id';
  end if;
  if (select count(*) from public.exercise_attempts where student_id = '00000000-0000-4000-8000-000000000f0a') <> 2 or (select count(*) from public.exercise_responses where student_id = '00000000-0000-4000-8000-000000000f0a') <> 4 then
    raise exception 'FAIL the same attempt sent twice is not saved once';
  end if;
  begin
    perform pg_temp.save(p_second => '{"submitted_answer":["x"]}', p_id => '00000000-0000-4000-8000-000000000fa1');
    raise exception 'FAIL other answers were accepted under an old attempt id';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform pg_temp.save(p_id => '00000000-0000-4000-8000-000000000fa1', p_student => '00000000-0000-4000-8000-000000000f0b');
    raise exception 'FAIL another student reused an attempt id';
  exception when invalid_parameter_value then null;
  end;
  raise notice 'ok   an attempt sent twice is saved once, and its id is not usable by another student';
  -- S2-15: an exercise of a lesson, deck or review has no set; a resend is still the same attempt.
  for i in 1..2 loop
    perform public.save_self_learn_attempt('00000000-0000-4000-8000-000000000f0a', null, 100, 1, 1,
      '[{"question_id":"00000000-0000-4000-8000-000000000f11","question_version":1,"submitted_answer":"a","grade_status":"correct","score_ratio":1,"graded_snapshot":{}}]',
      '00000000-0000-4000-8000-000000000fa2');
  end loop;
  if (select count(*) from public.exercise_attempts where exercise_set_id is null) <> 1 then
    raise exception 'FAIL an attempt without a set is not saved once';
  end if;
  raise notice 'ok   an attempt without a set is saved once';
  for i in 1..60 loop
    begin
      perform pg_temp.save();
    exception when raise_exception then
      if (select count(*) from public.exercise_attempts where student_id = '00000000-0000-4000-8000-000000000f0a') <> 60 then raise exception 'FAIL daily cap reached at the wrong count'; end if;
      perform pg_temp.save(p_id => '00000000-0000-4000-8000-000000000fa1');
      raise notice 'ok   60 attempts a day, and a resend of a saved one still works';
      return;
    end;
  end loop;
  raise exception 'FAIL no daily cap on attempts';
end $$;
reset role;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set local role %I', r);
    begin
      perform public.save_self_learn_attempt(null, null, 0, 0, 0, '[]');
      raise exception 'FAIL % can call save_self_learn_attempt', r;
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;
  raise notice 'ok   anon and authenticated are refused';
end $$;

rollback;
