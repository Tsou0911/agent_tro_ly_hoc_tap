-- M6-03: drip-released materials (PLATFORM_DESIGN §2.2, AGENTS.md rule 14). New material/chunk columns, material_completions,
-- and material_visible() behind the SELECT policies of materials, material_chunks, the materials bucket and match_chunks.
-- Idempotent: safe to run more than once on an existing project.
begin;

alter table public.materials
  add column if not exists kind text not null default 'document',
  add column if not exists release_at timestamptz,
  add column if not exists prerequisite_id uuid,
  add column if not exists duration_seconds integer;
alter table public.materials drop constraint if exists materials_kind_check;
alter table public.materials add constraint materials_kind_check check (kind in ('document', 'audio', 'video', 'transcript'));
alter table public.materials drop constraint if exists materials_duration_check;
alter table public.materials add constraint materials_duration_check check (duration_seconds >= 0);
alter table public.materials drop constraint if exists materials_prerequisite_not_self;
alter table public.materials add constraint materials_prerequisite_not_self check (prerequisite_id <> id);
alter table public.materials drop constraint if exists materials_prerequisite_fkey;
alter table public.materials add constraint materials_prerequisite_fkey foreign key (prerequisite_id, group_id)
  references public.materials(id, group_id) on delete set null (prerequisite_id);

alter table public.material_chunks
  add column if not exists page integer,
  add column if not exists start_ms integer,
  add column if not exists end_ms integer;
alter table public.material_chunks drop constraint if exists material_chunks_place_check;
alter table public.material_chunks add constraint material_chunks_place_check
  check (page > 0 and start_ms >= 0 and end_ms >= start_ms);

create table if not exists public.material_completions (
  material_id uuid not null,
  group_id uuid not null,
  student_id uuid not null references public.profiles(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (material_id, student_id),
  constraint material_completions_material_fkey foreign key (material_id, group_id)
    references public.materials(id, group_id) on delete cascade
);
alter table public.material_completions enable row level security;

-- Rule 14: the group teacher sees every material; an active student only released ones whose prerequisite they completed.
create or replace function public.material_visible(p_material uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.materials m
    where m.id = p_material and (
      learning_private.is_group_teacher(m.group_id)
      or (learning_private.is_group_student(m.group_id)
        and (m.release_at is null or m.release_at <= now())
        and (m.prerequisite_id is null or exists (
          select 1 from public.material_completions c
          where c.material_id = m.prerequisite_id and c.student_id = (select auth.uid())
        )))
    )
  );
$$;

-- Return type gains page/start_ms, so the function is dropped and recreated.
drop function if exists public.match_chunks(uuid, text, text, integer);
-- Nearest chunks by cosine similarity (P1-01). security invoker: material_chunks RLS still decides what the caller sees;
-- material_visible is repeated so a service_role caller (no auth.uid()) gets nothing instead of every chunk.
create function public.match_chunks(p_group_id uuid, p_embedding text, p_model text, p_limit integer default 8)
returns table (id uuid, material_id uuid, chunk_index integer, content text, page integer, start_ms integer, similarity double precision)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.material_id, c.chunk_index, c.content, c.page, c.start_ms,
    1 - (c.embedding operator(extensions.<=>) p_embedding::extensions.vector(768))
  from public.material_chunks c
  where c.group_id = p_group_id and c.embedding_model = p_model and c.embedding is not null
    and public.material_visible(c.material_id)
  order by c.embedding operator(extensions.<=>) p_embedding::extensions.vector(768)
  limit least(greatest(coalesce(p_limit, 8), 1), 20);
$$;

revoke all on public.material_completions from public, anon, authenticated, service_role;
grant select on public.material_completions to authenticated;
grant select, insert on public.material_completions to service_role;
revoke all on function public.material_visible(uuid) from public, anon, authenticated, service_role;
grant execute on function public.material_visible(uuid) to authenticated;
revoke all on function public.match_chunks(uuid, text, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.match_chunks(uuid, text, text, integer) to authenticated;

drop policy if exists materials_read on public.materials;
create policy materials_read on public.materials for select to authenticated
using (public.material_visible(id));
drop policy if exists material_chunks_read on public.material_chunks;
create policy material_chunks_read on public.material_chunks for select to authenticated
using (public.material_visible(material_id));
drop policy if exists material_completions_read on public.material_completions;
create policy material_completions_read on public.material_completions for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (student_id = (select auth.uid()) and learning_private.is_group_student(group_id))
);

-- Teachers keep reading their whole group folder; a student only objects of a material visible to them.
drop policy if exists learning_materials_read on storage.objects;
create policy learning_materials_read on storage.objects for select to authenticated
using (bucket_id = 'materials' and (
  learning_private.is_group_teacher(learning_private.material_path_group(name))
  or exists (select 1 from public.materials m where m.file_url = objects.name and public.material_visible(m.id))
));

commit;
