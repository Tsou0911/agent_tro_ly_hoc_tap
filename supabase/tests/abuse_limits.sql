-- Red-team round 2026-12-27: direct-write limits, exam lock after removal, answer folding, draft merge, passage search. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000d0a', 'al-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-000000000d0b', 'al-student@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-000000000d01', '00000000-0000-4000-8000-000000000d0a', 'AL');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-000000000d01', '00000000-0000-4000-8000-000000000d0b');
insert into public.tests (id, group_id, creator_id, title, due_date, is_published) values
  ('00000000-0000-4000-8000-000000000d02', '00000000-0000-4000-8000-000000000d01', '00000000-0000-4000-8000-000000000d0a', 'T', now() + interval '14 days', true);
insert into public.test_questions (id, test_id, order_index, question_type, prompt, options, correct_answer, points) values
  ('00000000-0000-4000-8000-000000000d11', '00000000-0000-4000-8000-000000000d02', 1, 'short_answer', 'Q1', '[]', 'don''t', 1),
  ('00000000-0000-4000-8000-000000000d12', '00000000-0000-4000-8000-000000000d02', 2, 'short_answer', 'Q2', '[]', 'look after', 1);

do $$
declare bad record;
begin
  for bad in select * from (values
    ('don''t', U&'don\2019t', true), ('don''t', U&'don\00B4t', true), ('look after', ' Look   after ', true),
    (normalize(U&'gr\00F6\00DFer', NFD), U&'gr\00F6\00DFer', true), ('a|b', 'B', true),
    ('don''t', 'dont', false), ('look after', 'lookafter', false), ('a|b', '', false)) as t(key, answer, want)
  loop
    if learning_private.accepts_answer(bad.key, bad.answer) is distinct from bad.want then
      raise exception 'FAIL accepts_answer(%, %) is not %', bad.key, bad.answer, bad.want;
    end if;
  end loop;
  raise notice 'ok   quotes, spaces and Unicode form do not decide an answer';
end $$;

-- A teacher cannot store material text without an uploaded file, nor reuse one file.
insert into storage.objects (bucket_id, name) values ('materials', '00000000-0000-4000-8000-000000000d01/book.txt');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000d0a","role":"authenticated"}';
do $$
declare g uuid := '00000000-0000-4000-8000-000000000d01';
  texts text[] := (select array_agg('cach dung chung ' || i order by i) from generate_series(1, 299) i) || array[U&'C\00E1ch d\00F9ng th\00EC ho\00E0n th\00E0nh tenses \8FC7\53BB'];
  got integer;
begin
  begin
    perform public.save_material(g, 'fake', g || '/none.txt', 'txt', array['x']);
    raise exception 'FAIL material without a file';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  perform public.save_material(g, 'book', g || '/book.txt', 'txt', texts);
  begin
    perform public.save_material(g, 'again', g || '/book.txt', 'txt', array['x']);
    raise exception 'FAIL one file saved twice';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'ok   a material needs its own uploaded file';

  select chunk_index into got from public.search_chunks(g, array['cach', U&'ho\00E0n'], '{}') limit 1;
  if got is distinct from 300 then raise exception 'FAIL the rare word did not win: %', got; end if;
  select chunk_index into got from public.search_chunks(g, '{}', array[U&'\8FC7\53BB']) limit 1;
  if got is distinct from 300 then raise exception 'FAIL substring search: %', got; end if;
  select chunk_index into got from public.search_chunks(g, '{}', '{}', array['hoan']) limit 1;
  if got is distinct from 300 then raise exception 'FAIL search without accents: %', got; end if;
  select chunk_index into got from public.search_chunks(g, '{}', '{}', array['tense']) limit 1;
  if got is distinct from 300 then raise exception 'FAIL search by another word form: %', got; end if;
  raise notice 'ok   search finds the one relevant passage of a long book';
end $$;
reset role;
update public.materials set release_at = now() + interval '1 day' where group_id = '00000000-0000-4000-8000-000000000d01';

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000d0b","role":"authenticated"}';
do $$
declare g uuid := '00000000-0000-4000-8000-000000000d01'; me uuid := '00000000-0000-4000-8000-000000000d0b'; bad record;
begin
  if exists (select 1 from public.search_chunks(g, array['cach'], '{}')) then raise exception 'FAIL student finds an unreleased passage'; end if;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000d0c","role":"authenticated"}', true);
  if exists (select 1 from public.search_chunks(g, array['cach'], '{}')) then raise exception 'FAIL an outsider finds a passage'; end if;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000d0b","role":"authenticated"}', true);
  for bad in select * from (values
    ('an old week', date '2001-01-01', '[]'::jsonb),
    ('a huge plan', date_trunc('week', now())::date, jsonb_build_array(repeat('x', 200001)))) as t(label, week, goals)
  loop
    begin
      insert into public.weekly_reflections (group_id, student_id, week_start, plan_goals) values (g, me, bad.week, bad.goals);
      raise exception 'FAIL accepted %', bad.label;
    exception when insufficient_privilege or check_violation then null;
    end;
  end loop;
  insert into public.weekly_reflections (group_id, student_id, week_start) values (g, me, date_trunc('week', now())::date);
  raise notice 'ok   reflections are limited to weeks near today and a normal size';
end $$;

-- Two pages of one exam: each saves only what it changed.
do $$
declare sid uuid := (public.start_exam('00000000-0000-4000-8000-000000000d02', 'web')).id; n integer := 0;
begin
  perform public.save_exam_answers(sid, '{"00000000-0000-4000-8000-000000000d11":"phone"}');
  perform public.save_exam_answers(sid, '{"00000000-0000-4000-8000-000000000d12":"laptop"}');
  if (select draft_answers from public.exam_sessions where id = sid)
    <> '{"00000000-0000-4000-8000-000000000d11":"phone","00000000-0000-4000-8000-000000000d12":"laptop"}' then
    raise exception 'FAIL a second page deleted answers';
  end if;
  raise notice 'ok   a second page keeps the answers of the first';
  begin
    for i in 1..31 loop
      insert into public.escalations (group_id, student_id, question)
      values ('00000000-0000-4000-8000-000000000d01', '00000000-0000-4000-8000-000000000d0b', 'q' || i);
      n := i;
    end loop;
    raise exception 'FAIL 31 questions accepted during an exam';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  if n <> 30 then raise exception 'FAIL stopped after %', n; end if;
  if not public.active_test_lock() then raise exception 'FAIL no lock during the exam'; end if;
  raise notice 'ok   30 questions a day also during an exam';
end $$;
reset role;

update public.memberships set status = 'removed' where student_id = '00000000-0000-4000-8000-000000000d0b';
set local role authenticated;
do $$
begin
  if public.active_test_lock() then raise exception 'FAIL a removed student stays locked'; end if;
  raise notice 'ok   the exam lock ends with the membership';
end $$;
reset role;

set local role service_role;
do $$
declare t uuid := '00000000-0000-4000-8000-000000000d0a'; r boolean[];
begin
  r := array[public.bump_stt_upload(t, 2, 1000000), public.bump_stt_upload(t, 2, 1000000), public.bump_stt_upload(t, 2, 1000000), public.bump_stt_upload(t, 9, 2)];
  if r <> array[true, true, false, false] then raise exception 'FAIL speech-to-text cap %', r; end if;
  raise notice 'ok   speech-to-text uploads are capped per teacher and in total';
end $$;
reset role;

rollback;
