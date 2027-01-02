-- Rule 12, S2-16: practice content and practice results are readable before an exam, hidden while it is open, back after it. Rolled back.
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000f01', 'pl-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-000000000f02', 'pl-student@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values ('00000000-0000-4000-8000-000000000f03', '00000000-0000-4000-8000-000000000f01', 'PL');
insert into public.memberships (group_id, student_id) values ('00000000-0000-4000-8000-000000000f03', '00000000-0000-4000-8000-000000000f02');
insert into public.tests (id, group_id, creator_id, title, due_date, time_limit_mins, is_published) values
  ('00000000-0000-4000-8000-000000000f04', '00000000-0000-4000-8000-000000000f03', '00000000-0000-4000-8000-000000000f01', 'Exam', now() + interval '1 day', 30, true);
insert into public.test_questions (test_id, order_index, question_type, prompt, options, correct_answer) values
  ('00000000-0000-4000-8000-000000000f04', 1, 'short_answer', 'Past of go?', '[]', 'went');
insert into public.knowledge_items (id, slug, language, level_system, display_level, kind, title_vi, status, author_id, reviewed_by) values
  ('00000000-0000-4000-8000-000000000f11', 's2-16-ja', 'ja-JP', 'JLPT', 'N5', 'vocab', 'word', 'verified', gen_random_uuid(), gen_random_uuid()),
  ('00000000-0000-4000-8000-000000000f12', 's2-16-draft', 'ko-KR', 'TOPIK', 'TOPIK I', 'vocab', 'word', 'pending_review', gen_random_uuid(), null);
insert into public.exercise_sets (id, slug, language, level_system, display_level, skill, title_vi, status, author_id, reviewed_by) values
  ('00000000-0000-4000-8000-000000000f13', 's2-16-set', 'ko-KR', 'TOPIK', 'TOPIK I', 'vocab', 'set', 'verified', gen_random_uuid(), gen_random_uuid());
insert into public.questions (id, slug, exercise_set_id, language, level_system, display_level, question_type, prompt_vi, status, author_id, reviewed_by) values
  ('00000000-0000-4000-8000-000000000f14', 's2-16-q', '00000000-0000-4000-8000-000000000f13', 'ko-KR', 'TOPIK', 'TOPIK I', 'mcq', 'q', 'verified', gen_random_uuid(), gen_random_uuid());
insert into public.vocab_memory (student_id, knowledge_item_id, box) values ('00000000-0000-4000-8000-000000000f02', '00000000-0000-4000-8000-000000000f11', 1);

create function pg_temp.readable() returns integer[] language sql as $$
  select array[
    (select count(*) from public.knowledge_items where slug like 's2-16-%'), (select count(*) from public.exercise_sets where slug = 's2-16-set'),
    (select count(*) from public.questions where slug = 's2-16-q'), (select count(*) from public.vocab_memory)]::integer[];
$$;
grant execute on function pg_temp.readable() to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000f02","role":"authenticated"}';
do $$
begin
  if pg_temp.readable() <> array[1, 1, 1, 1] then raise exception 'FAIL without an exam: % (want verified rows only)', pg_temp.readable(); end if;
  perform public.start_exam('00000000-0000-4000-8000-000000000f04', 'web');
  if pg_temp.readable() <> array[0, 0, 0, 0] then raise exception 'FAIL readable during the exam: %', pg_temp.readable(); end if;
  perform public.submit_test('00000000-0000-4000-8000-000000000f04', '{}');
  if pg_temp.readable() <> array[1, 1, 1, 1] then raise exception 'FAIL after the exam: %', pg_temp.readable(); end if;
  raise notice 'ok   practice tables are hidden exactly while an exam is open; unreviewed rows never show';
end $$;
reset role;

-- The server and the seeding script are not students: they read and write during any exam.
set local role service_role;
do $$
begin
  if (select count(*) from public.knowledge_items where slug like 's2-16-%') <> 2 then raise exception 'FAIL service_role cannot read all rows'; end if;
end $$;
reset role;
rollback;
