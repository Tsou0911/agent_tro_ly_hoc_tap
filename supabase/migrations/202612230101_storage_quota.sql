-- Idempotent: safe to run more than once on an existing project.
begin;

-- AUD-04: a teacher may store 100 MB over all their groups (materials + exam-audio), so one account cannot fill the shared
-- 1 GB. True when p_bytes more still fit for the teacher of p_group_id. Every file counts as at least 64 KiB, also when
-- its size is missing or malformed, so the number of files is bounded too.
-- There is no INSERT policy for these buckets: upload links and resumable sessions are authorised once, so a policy
-- cannot bound them. Only the server uploads, after it has checked the teacher, the group and this function.
-- shortcut: parallel uploads can overshoot by the files in flight; reserve bytes in a table if that is ever abused.
create or replace function public.storage_quota_left(p_group_id uuid, p_bytes bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select sum(greatest(case when o.metadata ->> 'size' ~ '^[0-9]{1,15}$' then (o.metadata ->> 'size')::bigint end, 64 * 1024))
    from storage.objects o
    join public.groups g on g.id = learning_private.material_path_group(o.name)
    where o.bucket_id in ('materials', 'exam-audio') and g.teacher_id = target.teacher_id
  ), 0) + greatest(p_bytes, 64 * 1024) <= 100 * 1024 * 1024
  from public.groups target where target.id = p_group_id;
$$;
revoke all on function public.storage_quota_left(uuid, bigint) from public, anon, authenticated, service_role;
grant execute on function public.storage_quota_left(uuid, bigint) to service_role;

drop policy if exists learning_materials_upload on storage.objects;
drop policy if exists exam_audio_teacher_upload on storage.objects;

commit;
