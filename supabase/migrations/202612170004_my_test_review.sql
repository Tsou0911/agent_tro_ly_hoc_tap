-- C-25: my_test_review lets the tutor explain a student's own graded test without exposing answer keys.
-- Idempotent: safe to run more than once on an existing project.
begin;

-- The student's own graded attempt, question by question (C-25 tutor tool). Never returns correct_answer or rubric.
-- Only after the due date, so classmates who have not submitted cannot learn answers through it.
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
  -- Same rules as submit_test: exact mcq match, short_answer by lower + trim_outer, essays ungraded (null).
  return query
  select q.id, q.order_index, q.question_type, q.prompt, q.options, attempt_answers ->> q.id::text,
    case q.question_type
      when 'mcq' then coalesce(q.correct_answer = attempt_answers ->> q.id::text, false)
      when 'short_answer' then coalesce(
        lower(q.correct_answer) = lower(learning_private.trim_outer(attempt_answers ->> q.id::text)), false)
    end
  from public.test_questions q
  where q.test_id = attempt_test
  order by q.order_index;
end;
$$;

revoke all on function public.my_test_review(uuid) from public, anon, authenticated, service_role;
grant execute on function public.my_test_review(uuid) to authenticated;

commit;
