-- M8-11: weekly study plan items (PLATFORM_DESIGN §2.3). Idempotent: safe to run more than once.
begin;

-- M8-11: the student's day-by-day plan for one week. Built by code (src/lib/progress/planner.ts) through
-- POST /api/plan; whether an item is done is computed from activity_events/material_completions when read.
create table if not exists public.study_plan_items (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  day date not null,
  skill text not null check (skill in ('listening', 'speaking', 'reading', 'writing')),
  material_id uuid references public.materials(id) on delete set null,
  minutes integer not null check (minutes between 5 and 240),
  created_at timestamptz not null default now(),
  constraint study_plan_items_day_in_week check (day between week_start and week_start + 6),
  unique (group_id, student_id, day)
);

alter table public.study_plan_items enable row level security;
revoke all on public.study_plan_items from public, anon, authenticated, service_role;
grant select on public.study_plan_items to authenticated;
grant select, insert, delete on public.study_plan_items to service_role;
drop policy if exists study_plan_items_read on public.study_plan_items;
create policy study_plan_items_read on public.study_plan_items for select to authenticated
using (student_id = (select auth.uid()) and learning_private.is_group_student(group_id));

commit;
