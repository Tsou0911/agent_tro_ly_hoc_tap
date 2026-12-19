-- M9-02b: teacher hints for Mewmew. Idempotent: safe to run more than once on an existing project.
begin;

-- Teacher hints for Mewmew (M9-02b): for the class, one material or one test question. Students read them as written.
create table if not exists public.lesson_hints (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  material_id uuid,
  question_id uuid references public.test_questions(id) on delete cascade,
  body text not null constraint lesson_hints_body_check check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  constraint lesson_hints_one_target check (num_nonnulls(material_id, question_id) <= 1),
  constraint lesson_hints_material_fkey foreign key (material_id, group_id)
    references public.materials(id, group_id) on delete cascade
);
create index if not exists lesson_hints_group_idx on public.lesson_hints (group_id, created_at);

alter table public.lesson_hints enable row level security;
revoke all on public.lesson_hints from public, anon, authenticated, service_role;
grant select, delete, insert (group_id, author_id, material_id, question_id, body) on public.lesson_hints to authenticated;

-- M9-02b: the caller's test with this question is over for them, by the rule of my_test_review (graded and past the due date).
-- Without it a question hint would be readable before the exam.
create or replace function learning_private.review_open(p_question_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.test_questions q
    join public.tests t on t.id = q.test_id
    join public.test_attempts a on a.test_id = t.id
    where q.id = p_question_id and a.student_id = (select auth.uid()) and learning_private.is_group_student(t.group_id)
      and a.status = 'graded' and t.due_date is not null and t.due_date <= now()
  );
$$;
revoke all on function learning_private.review_open(uuid) from public, anon, authenticated, service_role;
grant execute on function learning_private.review_open(uuid) to authenticated;

drop policy if exists lesson_hints_read on public.lesson_hints;
create policy lesson_hints_read on public.lesson_hints for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (learning_private.is_group_student(group_id) and not (select public.active_test_lock())
    and (material_id is null or public.material_visible(material_id))
    and (question_id is null or learning_private.review_open(question_id)))
);

drop policy if exists lesson_hints_create on public.lesson_hints;
create policy lesson_hints_create on public.lesson_hints for insert to authenticated
with check (
  learning_private.is_group_teacher(group_id) and author_id = (select auth.uid())
  and (question_id is null or exists (
    select 1 from public.test_questions q join public.tests t on t.id = q.test_id
    where q.id = question_id and t.group_id = lesson_hints.group_id
  ))
);

drop policy if exists lesson_hints_remove on public.lesson_hints;
create policy lesson_hints_remove on public.lesson_hints for delete to authenticated
using (learning_private.is_group_teacher(group_id));

commit;
