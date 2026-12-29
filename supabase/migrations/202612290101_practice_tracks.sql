-- Idempotent: safe to run more than once on an existing project.
-- S2-15: practice by grammar lesson and vocabulary deck. Apply it before seed-db.mjs and before deploying the app.
begin;

-- The vocabulary group of a word: '' for words sorted by level, else the name shown (TOEIC, IELTS, ...).
alter table public.knowledge_items add column if not exists collection text not null default '';

-- An exercise of a lesson, a deck or a review mixes questions of several sets, so its attempt has no set.
alter table public.exercise_attempts alter column exercise_set_id drop not null;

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
    -- Only the very same answers: other answers under an old id would be graded and shown without being recorded.
    if exists (select 1 from public.exercise_attempts a
      where a.id = p_attempt_id and a.student_id = p_student_id and a.exercise_set_id is not distinct from p_exercise_set_id)
      and not exists (
        select 1 from jsonb_to_recordset(p_responses) as r(question_id uuid, submitted_answer jsonb)
        where not exists (select 1 from public.exercise_responses e
          where e.attempt_id = p_attempt_id and e.question_id = r.question_id and e.submitted_answer = r.submitted_answer)
      ) then
      return p_attempt_id;
    end if;
    raise exception 'attempt id already used' using errcode = '22023';
  end if;
  if (select count(*) from public.exercise_attempts a
      where a.student_id = p_student_id and a.submitted_at > now() - interval '1 day') > 60 then
    raise exception 'Bạn đã nộp 60 bài tự luyện trong 24 giờ qua. Hãy nghỉ một chút rồi làm tiếp.';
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

-- S2-15: how well a student remembers a word after its last card (boxes: src/lib/exercise/memory.ts). Written by the server only.
create table if not exists public.vocab_memory (
  student_id uuid not null references public.profiles(id) on delete cascade,
  knowledge_item_id uuid not null references public.knowledge_items(id) on delete cascade,
  box smallint not null
    constraint vocab_memory_box_check check (box between 0 and 5),
  reviewed_at timestamptz not null default now(),
  primary key (student_id, knowledge_item_id)
);

alter table public.vocab_memory enable row level security;
revoke all on table public.vocab_memory from public, anon, authenticated, service_role;
grant select on table public.vocab_memory to authenticated;
grant select, insert, update, delete on table public.vocab_memory to service_role;

drop policy if exists vocab_memory_read on public.vocab_memory;
create policy vocab_memory_read on public.vocab_memory for select to authenticated
using (student_id = (select auth.uid()) and not (select public.active_test_lock()));

commit;
