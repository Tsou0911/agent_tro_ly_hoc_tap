-- M7-10: grading accepts every answer a key lists ("color | colour"), as gradeObjectiveAttempt already did. Grades already saved do not change.
begin;

-- True when the answer equals one of the accepted answers in the key, separated by "|" or a new line (matchesShortAnswer).
create or replace function learning_private.accepts_answer(p_key text, p_answer text) returns boolean
language sql immutable set search_path = '' as $$
  select exists (
    select 1 from regexp_split_to_table(p_key, E'[|\n]') k(value)
    where learning_private.trim_outer(k.value) <> ''
      and lower(learning_private.trim_outer(k.value)) = lower(learning_private.trim_outer(p_answer))
  );
$$;

-- Share (0..1) of a question's points an answer earns, null for rubric-graded essay/speaking. Same rules as
-- gradeObjectiveAttempt (src/lib/tests/grading.ts): mcq, and reading/listening with options, by exact option text;
-- short_answer and option-less reading/listening by accepts_answer; gap_fill per blank, partial credit.
create or replace function learning_private.answer_share(p_type text, p_options jsonb, p_key text, p_answer text) returns numeric
language sql immutable set search_path = '' as $$
  select case
    when p_type in ('essay', 'speaking') then null
    when p_type = 'gap_fill' then (
      select coalesce(avg(case when jsonb_typeof(a.value) = 'string'
        and learning_private.accepts_answer(k.value #>> '{}', a.value #>> '{}') then 1 else 0 end), 0)
      from jsonb_array_elements(learning_private.blank_list(p_key)) with ordinality k(value, n)
      left join jsonb_array_elements(learning_private.blank_list(p_answer)) with ordinality a(value, n) on a.n = k.n
    )
    when p_type = 'mcq' or (p_type in ('reading', 'listening') and jsonb_array_length(p_options) > 0) then
      case when p_key = p_answer then 1 else 0 end
    else case when learning_private.accepts_answer(p_key, p_answer) then 1 else 0 end
  end::numeric;
$$;

revoke all on function learning_private.accepts_answer(text, text) from public, anon, authenticated;

commit;
