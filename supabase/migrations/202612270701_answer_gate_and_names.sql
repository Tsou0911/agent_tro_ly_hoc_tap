-- Idempotent: safe to run more than once on an existing project.
-- Owner decisions 2026-12-27: a yes/no check that keeps typed answers out of AI replies, and real names on work left by removed students.
begin;

-- Folded words with single spaces and "n't" written out; other punctuation is dropped, so markdown or "has + lived" hides nothing.
create or replace function learning_private.answer_words(p_value text) returns text
language sql immutable strict set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(learning_private.fold_answer(p_value), 'n''t\M', ' not', 'g'), '[^[:alnum:]'']+', ' ', 'g'));
$$;

-- One yes/no per text: does it give away an accepted answer of a wrong question without options? The key never leaves the
-- database (AGENT_DESIGN §2; owner decision 2026-12-27). Server only: called by a student it would confirm guesses.
-- Null p_question_id checks every such question of the attempt. Not the student's own graded attempt: always yes.
create or replace function public.reveals_answer(p_student_id uuid, p_attempt_id uuid, p_question_id uuid, p_texts text[]) returns boolean[]
language plpgsql stable security definer set search_path = '' as $$
declare
  keys text[];
begin
  if not exists (select 1 from public.test_attempts a where a.id = p_attempt_id and a.student_id = p_student_id and a.status = 'graded') then
    return array(select true from unnest(p_texts));
  end if;
  select coalesce(array_agg(distinct w.word), '{}') into keys
  from public.test_attempts a
  join public.test_questions q on q.test_id = a.test_id and (p_question_id is null or q.id = p_question_id)
  cross join lateral (
    -- Blanks already right are no secret.
    select k.value #>> '{}' as accepted from jsonb_array_elements(learning_private.blank_list(q.correct_answer)) with ordinality k(value, n)
    left join jsonb_array_elements(learning_private.blank_list(a.answers ->> q.id::text)) with ordinality b(value, n) on b.n = k.n
    where q.question_type = 'gap_fill' and not learning_private.accepts_answer(k.value #>> '{}', coalesce(b.value #>> '{}', ''))
    union all
    select q.correct_answer where q.question_type in ('short_answer', 'reading', 'listening') and jsonb_array_length(q.options) = 0
      and not learning_private.accepts_answer(q.correct_answer, coalesce(a.answers ->> q.id::text, ''))
  ) x
  cross join lateral regexp_split_to_table(x.accepted, E'[|\n]') part(value)
  cross join lateral (select learning_private.answer_words(part.value)) w(word)
  -- A word the question itself shows ("___ (work)") may be named.
  where a.id = p_attempt_id and w.word <> '' and position(' ' || w.word || ' ' in ' ' || learning_private.answer_words(q.prompt) || ' ') = 0;
  return array(
    select exists (
      select 1 from unnest(keys) k(word) where case
        when k.word ~ '[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f\uac00-\ud7a3]' then
          -- No spaces between words: two characters count anywhere, one only quoted or after a word that recommends it.
          case when char_length(k.word) >= 2 then position(k.word in s.said) > 0
            else s.raw ~ ('[「『“"''‘(（《]' || k.word || '[」』”"''’)）》]') or s.raw ~ ('(thêm|dùng|điền|chọn|trợ từ|用|填|选|選)\s*' || k.word) end
        when char_length(k.word) >= 3 then position(' ' || k.word || ' ' in ' ' || s.said || ' ') > 0
        -- "in", "a": ordinary words unless quoted or recommended.
        else s.raw ~ ('["“‘«'']' || k.word || '["”’»'']')
          or ' ' || s.said || ' ' ~ (' (dùng|chọn|điền|thêm|phải là|từ|từ là|hợp là|đúng là|use|choose|takes?|preposition|article) ' || k.word || ' ')
      end
    )
    from unnest(p_texts) with ordinality t(value, n)
    cross join lateral (select learning_private.fold_answer(t.value) as raw, learning_private.answer_words(t.value) as said) s
    order by t.n
  );
end;
$$;
revoke all on function learning_private.answer_words(text) from public, anon, authenticated, service_role;
revoke all on function public.reveals_answer(uuid, uuid, uuid, text[]) from public, anon, authenticated, service_role;
grant execute on function public.reveals_answer(uuid, uuid, uuid, text[]) to service_role;

create or replace function learning_private.is_teacher_of_student(p_student_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.memberships m
    join public.groups g on g.id = m.group_id
    join public.profiles t on t.id = g.teacher_id
    join public.profiles s on s.id = m.student_id
    where s.id = p_student_id and s.role = 'student' and (m.status in ('active', 'pending')
        or exists (select 1 from public.test_attempts a join public.tests x on x.id = a.test_id where a.student_id = s.id and x.group_id = g.id)
        or exists (select 1 from public.exam_sessions e join public.tests x on x.id = e.test_id where e.student_id = s.id and x.group_id = g.id)
        or exists (select 1 from public.escalations q where q.student_id = s.id and q.group_id = g.id))
      and t.id = (select auth.uid()) and t.role = 'teacher'
  );
$$;

commit;
