-- Idempotent: safe to run more than once on an existing project.
-- The review listed questions in creation order, so with sections or shuffling its numbers differed from the exam.
begin;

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
    and a.status = 'graded' and t.due_date is not null and t.due_date <= now()
    and not public.active_test_lock(); -- rule 12
  if not found then
    raise insufficient_privilege;
  end if;
  -- Same rules as submit_test (answer_share); essay/speaking stay null.
  return query
  select q.id, q.order_index, q.question_type, q.prompt, q.options, attempt_answers ->> q.id::text,
    learning_private.answer_share(q.question_type, q.options, q.correct_answer, attempt_answers ->> q.id::text) = 1
  from public.test_questions q
  join public.tests t on t.id = q.test_id
  left join public.test_sections s on s.id = q.section_id
  left join public.exam_sessions e on e.test_id = q.test_id and e.student_id = (select auth.uid())
  where q.test_id = attempt_test
  -- The order the student saw (exam_questions), so question numbers match.
  order by s.order_index nulls first,
    (case when t.shuffle_questions then md5(e.order_seed::text || ':' || q.id::text) end) collate "C", q.order_index;
end;
$$;

commit;
