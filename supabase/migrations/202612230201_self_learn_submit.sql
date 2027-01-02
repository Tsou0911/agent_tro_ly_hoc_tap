-- Idempotent: safe to run more than once on an existing project.
begin;

-- AUD-04: one graded self-learning attempt and all its responses, saved whole or not at all. Server only: the route has
-- checked the student, the exam lock and the questions, and graded in TypeScript. Runs with the caller's own rights.
create or replace function public.save_self_learn_attempt(
  p_student_id uuid, p_exercise_set_id uuid, p_score numeric, p_correct_count integer, p_total_count integer, p_responses jsonb
)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_attempt_id uuid;
  saved integer;
begin
  insert into public.exercise_attempts (exercise_set_id, student_id, score, correct_count, total_count)
  values (p_exercise_set_id, p_student_id, p_score, p_correct_count, p_total_count)
  returning id into v_attempt_id;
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
revoke all on function public.save_self_learn_attempt(uuid, uuid, numeric, integer, integer, jsonb)
from public, anon, authenticated, service_role;
grant execute on function public.save_self_learn_attempt(uuid, uuid, numeric, integer, integer, jsonb) to service_role;

commit;
