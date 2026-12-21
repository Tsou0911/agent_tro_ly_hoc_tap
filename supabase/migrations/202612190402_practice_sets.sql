-- M9-03 B: teacher-generated practice sets (questions & keywords) shared across the class. Idempotent.
begin;

create table if not exists public.practice_sets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  material_id uuid not null,
  kind text not null constraint practice_sets_kind_check check (kind in ('questions', 'keywords')),
  status text not null default 'draft' constraint practice_sets_status_check check (status in ('draft', 'published')),
  items jsonb not null default '[]' constraint practice_sets_items_check check (jsonb_typeof(items) = 'array'),
  answers jsonb not null default '{}' constraint practice_sets_answers_check check (jsonb_typeof(answers) = 'object'),
  updated_at timestamptz not null default now(),
  constraint practice_sets_material_kind_key unique (material_id, kind),
  constraint practice_sets_material_fkey foreign key (material_id, group_id)
    references public.materials(id, group_id) on delete cascade
);

create index if not exists practice_sets_group_idx on public.practice_sets (group_id, material_id);

alter table public.practice_sets enable row level security;
revoke all on public.practice_sets from public, anon, authenticated, service_role;
-- Column-level select without answers: even a direct PostgREST query by a student never reads answers (rule 3).
grant select (id, group_id, material_id, kind, status, items, updated_at) on public.practice_sets to authenticated;
grant select, insert, update, delete on public.practice_sets to service_role;

drop policy if exists practice_sets_read on public.practice_sets;
create policy practice_sets_read on public.practice_sets for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (status = 'published' and public.material_visible(material_id))
);

commit;
