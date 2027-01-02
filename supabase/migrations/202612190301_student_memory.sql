-- M9-02c: what Mewmew remembers about a student. Apply before deploying the code.
-- Idempotent: safe to run more than once on an existing project.
begin;

-- What Mewmew remembers about a student in one class (M9-02c): the explanation style they chose and the question types
-- they keep getting wrong (computed by code). Written only by the server; no free text.
create table if not exists public.student_memory (
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  explain_style text not null default 'steps'
    constraint student_memory_style_check check (explain_style in ('short', 'steps', 'examples')),
  use_weak_points boolean not null default true,
  weak_points jsonb not null default '[]'
    constraint student_memory_weak_points_check check (jsonb_typeof(weak_points) = 'array'),
  weak_points_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (group_id, student_id)
);

alter table public.student_memory enable row level security;
revoke all on table public.student_memory from public, anon, authenticated, service_role;
grant select on public.student_memory to authenticated;
grant select, insert, update on public.student_memory to service_role;

drop policy if exists student_memory_own on public.student_memory;
create policy student_memory_own on public.student_memory for select to authenticated
using (student_id = (select auth.uid()) and learning_private.is_group_student(group_id));

commit;
