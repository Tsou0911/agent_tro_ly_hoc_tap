-- M6-06: a student's material list with lock state. Locked materials show only title and reason, never content or file.
-- Idempotent: safe to run more than once.
begin;

drop function if exists public.my_materials(uuid);
create function public.my_materials(p_group_id uuid)
returns table (
  id uuid, title text, kind text, duration_seconds integer, release_at timestamptz,
  prerequisite_id uuid, prerequisite_title text, unlocked boolean, completed boolean, file_url text, created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select m.id, m.title, m.kind, m.duration_seconds, m.release_at, m.prerequisite_id, p.title,
    v.unlocked, c.material_id is not null,
    case when v.unlocked then m.file_url end, m.created_at
  from public.materials m
  left join public.materials p on p.id = m.prerequisite_id
  left join public.material_completions c on c.material_id = m.id and c.student_id = (select auth.uid())
  cross join lateral (select public.material_visible(m.id) as unlocked) v
  where m.group_id = p_group_id and learning_private.is_group_student(p_group_id)
  order by m.created_at;
$$;

revoke all on function public.my_materials(uuid) from public, anon, authenticated, service_role;
grant execute on function public.my_materials(uuid) to authenticated;

commit;
