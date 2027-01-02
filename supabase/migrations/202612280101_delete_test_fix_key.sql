-- Idempotent: safe to run more than once on an existing project.
-- Teachers delete a test nobody has started, and correct an answer key (submitted attempts are graded again).
-- Run before deploying the code that calls delete_test and fix_answer_key.
begin;

-- A teacher removes a test nobody has started; a started one stays, with its answers. Returns the audio files no other
-- test uses, for the server to remove from Storage.
create or replace function public.delete_test(p_test_id uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  audio text[];
begin
  -- The row lock makes a student who is just starting wait; their session then fails on the deleted test.
  perform 1 from public.tests t where t.id = p_test_id and learning_private.is_group_teacher(t.group_id) for update;
  if not found then
    raise insufficient_privilege;
  end if;
  if exists (select 1 from public.exam_sessions s where s.test_id = p_test_id)
    or exists (select 1 from public.test_attempts a where a.test_id = p_test_id)
    or exists (select 1 from learning_private.test_starts s where s.test_id = p_test_id) then
    raise exception 'Đã có học viên làm bài này nên không xóa được.';
  end if;
  select coalesce(array_agg(distinct s.audio_path), '{}') into audio from public.test_sections s
  where s.test_id = p_test_id and s.audio_path is not null
    and not exists (select 1 from public.test_sections o where o.audio_path = s.audio_path and o.test_id <> p_test_id);
  delete from public.tests t where t.id = p_test_id; -- destructive: ok (the teacher's own test, never started; owner request 2026-12-28; runtime only)
  return audio;
end;
$$;

-- A teacher corrects the key of an objective question; every submitted attempt is graded again with the rules of
-- submit_attempt. teacher_score is the teacher's own decision and stays. Returns how many automatic scores changed.
create or replace function public.fix_answer_key(p_question_id uuid, p_correct_answer text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  question public.test_questions%rowtype;
  answer_key text := learning_private.trim_outer(p_correct_answer);
  changed integer;
begin
  select q.* into question from public.test_questions q join public.tests t on t.id = q.test_id
  where q.id = p_question_id and learning_private.is_group_teacher(t.group_id);
  if not found then
    raise insufficient_privilege;
  end if;
  if question.question_type in ('essay', 'speaking') then
    raise exception 'Câu tự luận và câu nói không có đáp án để sửa.';
  end if;
  if coalesce(answer_key, '') = '' then
    raise exception 'Hãy nhập đáp án.';
  end if;
  if (question.question_type = 'mcq' or (question.question_type in ('reading', 'listening') and jsonb_array_length(question.options) > 0))
    and not (question.options ? answer_key) then
    raise exception 'Đáp án phải là một trong các lựa chọn.';
  end if;
  if question.question_type = 'gap_fill' and (
    jsonb_array_length(learning_private.blank_list(answer_key)) <> jsonb_array_length(learning_private.blank_list(question.correct_answer))
    or exists (select 1 from jsonb_array_elements(learning_private.blank_list(answer_key)) b(value)
      where jsonb_typeof(b.value) <> 'string' or btrim(b.value #>> '{}') = '')
  ) then
    raise exception 'Câu điền chỗ trống cần đáp án cho từng ô.';
  end if;

  -- One correction at a time per test. submit_attempt locks its session first, so a submission under way finishes and is
  -- graded again below, and a later one waits and reads the new key.
  perform 1 from public.tests t where t.id = question.test_id for no key update;
  perform 1 from public.exam_sessions s where s.test_id = question.test_id order by s.id for update;
  update public.test_questions q set correct_answer = answer_key where q.id = p_question_id;

  with graded as (
    select a.id, round(100 * coalesce(sum(q.points * learning_private.answer_share(
      q.question_type, q.options, q.correct_answer, a.answers ->> q.id::text)), 0) / sum(q.points), 2) as score
    from public.test_attempts a join public.test_questions q on q.test_id = a.test_id
    where a.test_id = question.test_id group by a.id
  )
  update public.test_attempts a set auto_score = g.score from graded g where g.id = a.id and a.auto_score <> g.score;
  get diagnostics changed = row_count;
  return changed;
end;
$$;

revoke all on function public.delete_test(uuid), public.fix_answer_key(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.delete_test(uuid), public.fix_answer_key(uuid, text) to authenticated;
-- scripts/delete-account.ts finds the class folders of a deleted teacher in Storage.
grant select (id, teacher_id) on public.groups to service_role;

commit;
