-- M6-04: save_material also stores where each chunk sits (PDF page, audio/transcript timestamps),
-- the material kind and its duration. Idempotent: safe to run more than once.
begin;

-- The argument list changes, so the old 5-argument version must go (an overload would make 5-argument calls ambiguous).
drop function if exists public.save_material(uuid, text, text, text, text[]);
drop function if exists public.save_material(uuid, text, text, text, text[], jsonb, text, integer);
create function public.save_material(
  p_group_id uuid, p_title text, p_file_url text, p_file_type text, p_chunks text[],
  p_chunk_meta jsonb default '[]', p_kind text default 'document', p_duration_seconds integer default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  material_id_saved uuid;
begin
  if not learning_private.is_group_teacher(p_group_id) then
    raise insufficient_privilege;
  end if;

  if p_file_url is null or split_part(p_file_url, '/', 1) <> p_group_id::text
    or split_part(p_file_url, '/', 2) = '' then
    raise exception 'Đường dẫn tài liệu không hợp lệ.';
  end if;
  if coalesce(cardinality(p_chunks), 0) = 0 or array_ndims(p_chunks) <> 1
    or exists (select 1 from unnest(p_chunks) as chunk(content) where nullif(btrim(chunk.content), '') is null) then
    raise exception 'Tài liệu cần có nội dung.';
  end if;
  if jsonb_typeof(coalesce(p_chunk_meta, '[]')) <> 'array' then
    raise exception 'Vị trí đoạn không hợp lệ.';
  end if;

  insert into public.materials (group_id, uploader_id, title, file_url, file_type, kind, duration_seconds)
  values (p_group_id, auth.uid(), btrim(p_title), p_file_url, p_file_type, coalesce(p_kind, 'document'), p_duration_seconds)
  returning id into material_id_saved;

  -- M6-04: element i of p_chunk_meta ({page?, start_ms?, end_ms?}) describes chunk i; missing elements leave the place null.
  insert into public.material_chunks (material_id, group_id, chunk_index, content, page, start_ms, end_ms)
  select material_id_saved, p_group_id, chunk.position::integer, chunk.content,
    (place.meta ->> 'page')::integer, (place.meta ->> 'start_ms')::integer, (place.meta ->> 'end_ms')::integer
  from unnest(p_chunks) with ordinality as chunk(content, position)
  cross join lateral (select coalesce(p_chunk_meta, '[]') -> (chunk.position::integer - 1) as meta) as place;

  return material_id_saved;
end;
$$;

revoke all on function public.save_material(uuid, text, text, text, text[], jsonb, text, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.save_material(uuid, text, text, text, text[], jsonb, text, integer) to authenticated;

commit;
