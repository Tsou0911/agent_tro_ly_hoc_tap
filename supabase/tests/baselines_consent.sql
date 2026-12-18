-- M8-06 + M8-07: writing and voice samples are server only, and withdrawing a consent deletes that kind for that student
-- only. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000020aa', 'bl-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000020ab', 'bl-student-a@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000020ac', 'bl-student-b@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020aa', 'BL');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020ab'),
  ('00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020ac');
insert into public.tests (id, group_id, creator_id, title, is_published) values
  ('00000000-0000-4000-8000-0000000020b1', '00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020aa', 'Speak', true);
insert into public.test_questions (id, test_id, order_index, question_type, prompt, rubric) values
  ('00000000-0000-4000-8000-0000000020c1', '00000000-0000-4000-8000-0000000020b1', 1, 'speaking', 'Talk.', 'Fluency');
insert into public.exam_sessions (id, test_id, student_id, client_kind, order_seed, started_at) values
  ('00000000-0000-4000-8000-0000000020d1', '00000000-0000-4000-8000-0000000020b1', '00000000-0000-4000-8000-0000000020ab', 'web', 1, now()),
  ('00000000-0000-4000-8000-0000000020d2', '00000000-0000-4000-8000-0000000020b1', '00000000-0000-4000-8000-0000000020ac', 'web', 1, now());
insert into public.practice_sessions (id, group_id, student_id, mode, topic, input_summary, duration_seconds) values
  ('00000000-0000-4000-8000-0000000020e1', '00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020ab', 'writing', 'City', 'text', 60);

set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
insert into public.writing_baselines (group_id, student_id, source_id, features) values
  ('00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020ab', '00000000-0000-4000-8000-0000000020e1', '{"ttr":0.5}');
insert into public.voice_baselines (session_id, question_id, group_id, student_id, features) values
  ('00000000-0000-4000-8000-0000000020d1', '00000000-0000-4000-8000-0000000020c1', '00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020ab', '{"wpm":100}'),
  ('00000000-0000-4000-8000-0000000020d2', '00000000-0000-4000-8000-0000000020c1', '00000000-0000-4000-8000-0000000020a1', '00000000-0000-4000-8000-0000000020ac', '{"wpm":100}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000020ab","role":"authenticated"}';
do $$
begin
  begin
    perform 1 from public.voice_baselines;
    raise exception 'FAIL voice samples readable from the browser';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.writing_baselines;
    raise exception 'FAIL writing samples readable from the browser';
  exception when insufficient_privilege then
    raise notice 'ok   samples are server only';
  end;
  perform public.record_consent('voice_baseline', false, 'v');
end $$;
reset role;
do $$
begin
  if (select array_agg(v.session_id::text) from public.voice_baselines v where v.group_id = '00000000-0000-4000-8000-0000000020a1') <> array['00000000-0000-4000-8000-0000000020d2']
    or (select count(*) from public.writing_baselines w where w.group_id = '00000000-0000-4000-8000-0000000020a1') <> 1 then
    raise exception 'FAIL withdrawing the voice consent must delete only this student''s voice samples';
  end if;
  raise notice 'ok   voice consent withdrawn: own voice samples deleted, classmate''s and writing samples kept';
end $$;
set local role authenticated;
select public.record_consent('writing_baseline', false, 'v');
reset role;
do $$
begin
  if exists (select 1 from public.writing_baselines w where w.student_id = '00000000-0000-4000-8000-0000000020ab') then
    raise exception 'FAIL writing samples survive the withdrawal';
  end if;
  raise notice 'ok   writing consent withdrawn: own style samples deleted';
end $$;

rollback;
