-- Idempotent: safe to run more than once on an existing project.
-- A failure on our side no longer costs the student a call, a recording, a mastery step or a duplicate attempt.
begin;

-- Gives today's call back when no AI answered. Only the student's own counter: the group and platform budgets keep it.
create or replace function public.refund_student_llm_usage(p_group_id uuid, p_student_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.llm_student_usage set calls = calls - 1
  where group_id = p_group_id and student_id = p_student_id and calls > 0
    and day = (now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;
create or replace function public.refund_self_learn_llm_usage(p_student_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.llm_self_usage set calls = calls - 1
  where student_id = p_student_id and calls > 0 and day = (now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;
revoke all on function public.refund_student_llm_usage(uuid, uuid), public.refund_self_learn_llm_usage(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.refund_student_llm_usage(uuid, uuid), public.refund_self_learn_llm_usage(uuid) to service_role;

-- Storage refused the file after save_exam_recording counted it: the try is given back.
create or replace function public.refund_exam_recording(p_session_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.exam_sessions set recording_uploads = recording_uploads - 1
  where id = p_session_id and recording_uploads > 0;
$$;
revoke all on function public.refund_exam_recording(uuid) from public, anon, authenticated, service_role;
grant execute on function public.refund_exam_recording(uuid) to service_role;

-- A finished practice and the mastery it leads to, saved together or not at all: a resend after a failure would
-- otherwise find the session saved and never move the mastery. Server only; the route computes both.
create or replace function public.save_practice(
  p_id uuid, p_group_id uuid, p_student_id uuid, p_mode text, p_topic text, p_input_summary text, p_duration_seconds integer,
  p_ai_feedback jsonb, p_score numeric, p_skill text, p_mastery numeric
)
returns uuid language plpgsql set search_path = '' as $$
begin
  insert into public.practice_sessions (id, group_id, student_id, mode, topic, input_summary, duration_seconds, ai_feedback, score)
  values (p_id, p_group_id, p_student_id, p_mode, p_topic, p_input_summary, p_duration_seconds, p_ai_feedback, p_score);
  insert into public.skill_mastery (group_id, student_id, skill, mastery_prob, updated_at)
  values (p_group_id, p_student_id, p_skill, p_mastery, now())
  on conflict (group_id, student_id, skill) do update set mastery_prob = excluded.mastery_prob, updated_at = excluded.updated_at;
  return p_id;
end;
$$;
revoke all on function public.save_practice(uuid, uuid, uuid, text, text, text, integer, jsonb, numeric, text, numeric)
from public, anon, authenticated, service_role;
grant execute on function public.save_practice(uuid, uuid, uuid, text, text, text, integer, jsonb, numeric, text, numeric) to service_role;

drop function if exists public.save_self_learn_attempt(uuid, uuid, numeric, integer, integer, jsonb);
create or replace function public.save_self_learn_attempt(
  p_student_id uuid, p_exercise_set_id uuid, p_score numeric, p_correct_count integer, p_total_count integer, p_responses jsonb,
  p_attempt_id uuid default null -- chosen by the page, so a resend after a lost connection is not a second attempt
)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_attempt_id uuid;
  saved integer;
begin
  insert into public.exercise_attempts (id, exercise_set_id, student_id, score, correct_count, total_count)
  values (coalesce(p_attempt_id, gen_random_uuid()), p_exercise_set_id, p_student_id, p_score, p_correct_count, p_total_count)
  on conflict (id) do nothing
  returning id into v_attempt_id;
  if v_attempt_id is null then
    if exists (select 1 from public.exercise_attempts a
      where a.id = p_attempt_id and a.student_id = p_student_id and a.exercise_set_id = p_exercise_set_id) then
      return p_attempt_id;
    end if;
    raise exception 'attempt id already used' using errcode = '22023';
  end if;
  insert into public.exercise_responses (
    attempt_id, question_id, student_id, question_version, submitted_answer, grade_status, score_ratio, graded_snapshot
  )
  select v_attempt_id, r.question_id, p_student_id, r.question_version, r.submitted_answer, r.grade_status, r.score_ratio, r.graded_snapshot
  from jsonb_to_recordset(p_responses) as r(
    question_id uuid, question_version integer, submitted_answer jsonb, grade_status text, score_ratio numeric, graded_snapshot jsonb
  );
  get diagnostics saved = row_count;
  if saved = 0 or saved is distinct from p_total_count then
    raise exception 'responses do not match total_count' using errcode = '22023';
  end if;
  return v_attempt_id;
end;
$$;
revoke all on function public.save_self_learn_attempt(uuid, uuid, numeric, integer, integer, jsonb, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.save_self_learn_attempt(uuid, uuid, numeric, integer, integer, jsonb, uuid) to service_role;

commit;
