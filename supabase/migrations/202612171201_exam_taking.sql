-- M7-04: exam taking page. Autosaved answers on the session, atomic listening-play counting, and submit_test that
-- grades the M7 question types and closes the caller's exam session in the same transaction. Idempotent.
begin;

alter table public.exam_sessions add column if not exists draft_answers jsonb not null default '{}';

-- A gap_fill key or answer as a JSON array; anything malformed counts as no blanks instead of failing the submit.
drop function if exists learning_private.blank_list(text);
create function learning_private.blank_list(p_value text) returns jsonb
language plpgsql immutable set search_path = '' as $$
begin
  return case when jsonb_typeof(p_value::jsonb) = 'array' then p_value::jsonb else '[]'::jsonb end;
exception when others then
  return '[]'::jsonb;
end;
$$;

-- Share (0..1) of a question's points an answer earns, null for rubric-graded essay/speaking. Same rules as
-- gradeObjectiveAttempt (src/lib/tests/grading.ts): mcq, and reading/listening with options, by exact option text;
-- short_answer and option-less reading/listening by lower + trim_outer; gap_fill per blank, partial credit.
drop function if exists learning_private.answer_share(text, jsonb, text, text);
create function learning_private.answer_share(p_type text, p_options jsonb, p_key text, p_answer text) returns numeric
language sql immutable set search_path = '' as $$
  select case
    when p_type in ('essay', 'speaking') then null
    when p_type = 'gap_fill' then (
      select coalesce(avg(case when jsonb_typeof(a.value) = 'string'
        and lower(learning_private.trim_outer(a.value #>> '{}')) = lower(learning_private.trim_outer(k.value #>> '{}')) then 1 else 0 end), 0)
      from jsonb_array_elements(learning_private.blank_list(p_key)) with ordinality k(value, n)
      left join jsonb_array_elements(learning_private.blank_list(p_answer)) with ordinality a(value, n) on a.n = k.n
    )
    when p_type = 'mcq' or (p_type in ('reading', 'listening') and jsonb_array_length(p_options) > 0) then
      case when p_key = p_answer then 1 else 0 end
    else case when lower(p_key) = lower(learning_private.trim_outer(p_answer)) then 1 else 0 end
  end::numeric;
$$;

-- Answers keyed by lowercase question id of p_test_id, each a string of at most 10000 characters.
drop function if exists learning_private.checked_answers(uuid, jsonb);
create function learning_private.checked_answers(p_test_id uuid, p_answers jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if jsonb_typeof(p_answers) is distinct from 'object' then
    raise exception 'Câu trả lời không hợp lệ.';
  end if;
  if (select count(*) from jsonb_each(p_answers)) > 80 or exists (
    select 1 from jsonb_each(p_answers) a(question_id, answer)
    where jsonb_typeof(a.answer) <> 'string' or char_length(a.answer #>> '{}') > 10000
      or not exists (
        select 1 from public.test_questions q where q.test_id = p_test_id and q.id::text = lower(a.question_id collate "C")
      )
  ) then
    raise exception 'Câu trả lời không hợp lệ.';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_answers) as k(question_id)
    group by lower(k.question_id collate "C") having count(*) > 1
  ) then
    raise exception 'Câu trả lời không hợp lệ.';
  end if;
  return (select coalesce(jsonb_object_agg(lower(a.question_id collate "C"), a.answer), '{}'::jsonb)
    from jsonb_each(p_answers) a(question_id, answer));
end;
$$;

-- M7-04: an exam session (start_exam) takes the place of test_starts; its autosaved answers are merged under the
-- submitted ones and the session is closed in the same transaction. Grading covers every type via answer_share.
create or replace function public.submit_test(p_test_id uuid, p_answers jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  exam public.tests%rowtype;
  exam_session public.exam_sessions%rowtype;
  in_exam boolean;
  deadline_at timestamptz;
  submitted timestamptz;
  answers_by_id jsonb;
  earned_points numeric;
  total_points numeric;
  final_auto_score numeric;
  has_essay boolean;
  attempt_id_created uuid;
begin
  select * into exam from public.tests t where t.id = p_test_id;
  if not found or not exam.is_published or not learning_private.is_group_student(exam.group_id) then
    raise insufficient_privilege;
  end if;

  -- Serialize attempts for this student/test pair before checking submission and time.
  select * into exam_session from public.exam_sessions s
  where s.test_id = p_test_id and s.student_id = caller_id for update;
  in_exam := found;
  if in_exam then
    if exam_session.status = 'submitted' then
      raise unique_violation using message = 'Bài kiểm tra đã được nộp.';
    end if;
    if exam_session.status <> 'active' then
      raise exception 'Phiên thi không còn mở.';
    end if;
    deadline_at := exam_session.deadline;
  else
    select s.deadline into deadline_at from learning_private.test_starts s
    where s.test_id = p_test_id and s.student_id = caller_id for update;
    if not found then
      raise exception 'Hãy bắt đầu bài kiểm tra trước khi nộp.';
    end if;
  end if;
  if exists (select 1 from public.test_attempts a where a.test_id = p_test_id and a.student_id = caller_id) then
    raise unique_violation using message = 'Bài kiểm tra đã được nộp.';
  end if;
  submitted := clock_timestamp();
  if submitted >= least(deadline_at, exam.due_date) then
    if not in_exam then
      raise exception 'Bài kiểm tra đã hết hạn.';
    end if;
    -- The exam page submits itself at the deadline: only answers autosaved in time count.
    p_answers := '{}';
    submitted := least(deadline_at, exam.due_date);
  end if;

  answers_by_id := learning_private.checked_answers(p_test_id, p_answers);
  if in_exam then
    answers_by_id := exam_session.draft_answers || answers_by_id;
    update public.exam_sessions s set status = 'submitted' where s.id = exam_session.id;
  end if;

  select sum(q.points), bool_or(q.question_type in ('essay', 'speaking')),
    coalesce(sum(q.points * learning_private.answer_share(q.question_type, q.options, q.correct_answer, answers_by_id ->> q.id::text)), 0)
  into total_points, has_essay, earned_points
  from public.test_questions q where q.test_id = p_test_id;
  if total_points is null then
    raise exception 'Bài kiểm tra chưa có câu hỏi.';
  end if;
  final_auto_score := round(100 * earned_points / total_points, 2);

  insert into public.test_attempts (test_id, student_id, answers, auto_score, status, submitted_at)
  values (p_test_id, caller_id, answers_by_id, final_auto_score, case when has_essay then 'submitted' else 'graded' end, submitted)
  returning id into attempt_id_created;

  insert into public.activity_events (group_id, student_id, event_type, metadata, created_at)
  values (
    exam.group_id, caller_id, 'test_completed',
    jsonb_build_object('test_id', p_test_id, 'attempt_id', attempt_id_created), submitted
  );
  return attempt_id_created;
end;
$$;

-- Same signature; now reviews every question type with submit_test's rules (answer_share).
create or replace function public.my_test_review(p_attempt_id uuid)
returns table (
  question_id uuid, order_index integer, question_type text, prompt text, options jsonb, my_answer text, is_correct boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  attempt_test uuid;
  attempt_answers jsonb;
begin
  select a.test_id, a.answers into attempt_test, attempt_answers
  from public.test_attempts a join public.tests t on t.id = a.test_id
  where a.id = p_attempt_id and a.student_id = (select auth.uid()) and learning_private.is_group_student(t.group_id)
    and a.status = 'graded' and t.due_date is not null and t.due_date <= now();
  if not found then
    raise insufficient_privilege;
  end if;
  -- Same rules as submit_test (answer_share); essay/speaking stay null.
  return query
  select q.id, q.order_index, q.question_type, q.prompt, q.options, attempt_answers ->> q.id::text,
    learning_private.answer_share(q.question_type, q.options, q.correct_answer, attempt_answers ->> q.id::text) = 1
  from public.test_questions q
  where q.test_id = attempt_test
  order by q.order_index;
end;
$$;

-- Autosave: replaces the caller's draft answers while the session is active and before its deadline.
drop function if exists public.save_exam_answers(uuid, jsonb);
create function public.save_exam_answers(p_session_id uuid, p_answers jsonb) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  exam_session public.exam_sessions%rowtype;
begin
  select * into exam_session from public.exam_sessions s
  where s.id = p_session_id and s.student_id = (select auth.uid()) for update;
  if not found or not exists (
    select 1 from public.tests t where t.id = exam_session.test_id and learning_private.is_group_student(t.group_id)
  ) then
    raise insufficient_privilege;
  end if;
  if exam_session.status <> 'active' then
    raise exception 'Phiên thi không còn mở.';
  end if;
  if clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;
  update public.exam_sessions s set draft_answers = learning_private.checked_answers(exam_session.test_id, p_answers)
  where s.id = p_session_id;
  return clock_timestamp();
end;
$$;

-- Counts one listening play for a section of the caller's active session and returns plays used.
-- PT409 (HTTP 409) when no play is left; the route signs the audio URL only after this succeeds.
drop function if exists public.use_exam_audio_play(uuid, uuid);
create function public.use_exam_audio_play(p_session_id uuid, p_section_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  exam_session public.exam_sessions%rowtype;
  allowed integer;
  used integer;
begin
  select * into exam_session from public.exam_sessions s where s.id = p_session_id and s.student_id = (select auth.uid());
  if not found or not exists (
    select 1 from public.tests t where t.id = exam_session.test_id and learning_private.is_group_student(t.group_id)
  ) then
    raise insufficient_privilege;
  end if;
  select coalesce(s.max_plays, 1) into allowed from public.test_sections s
  where s.id = p_section_id and s.test_id = exam_session.test_id and s.audio_path is not null;
  if not found then
    raise insufficient_privilege;
  end if;
  if exam_session.status <> 'active' then
    raise exception 'Phiên thi không còn mở.';
  end if;
  if clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;
  -- One statement: two concurrent requests cannot both take the last play.
  insert into public.exam_audio_plays as p (session_id, section_id, plays_used) values (p_session_id, p_section_id, 1)
  on conflict (session_id, section_id) do update set plays_used = p.plays_used + 1 where p.plays_used < allowed
  returning p.plays_used into used;
  if used is null then
    raise sqlstate 'PT409' using message = 'Bạn đã dùng hết lượt nghe của phần này.';
  end if;
  return used;
end;
$$;

revoke all on function learning_private.blank_list(text), learning_private.answer_share(text, jsonb, text, text),
  learning_private.checked_answers(uuid, jsonb)
from public, anon, authenticated, service_role;
revoke all on function public.save_exam_answers(uuid, jsonb), public.use_exam_audio_play(uuid, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.save_exam_answers(uuid, jsonb), public.use_exam_audio_play(uuid, uuid)
to authenticated;
-- /api/exam/audio reads the section's audio_path with the server client after use_exam_audio_play succeeds.
grant select on public.test_sections to service_role;

commit;
