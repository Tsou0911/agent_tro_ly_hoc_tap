-- M6-03: a student sees only released materials whose prerequisite they completed (rows, chunks, Storage, match_chunks);
-- the teacher sees all; students cannot write completions. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000daa', 'drip-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-000000000dab', 'drip-student@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-000000000da1', '00000000-0000-4000-8000-000000000daa', 'Drip'),
  ('00000000-0000-4000-8000-000000000da2', '00000000-0000-4000-8000-000000000daa', 'Drip 2');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-000000000da1', '00000000-0000-4000-8000-000000000dab');
-- db1 released yesterday, db2 releases tomorrow, db3 needs db1 completed first.
insert into public.materials (id, group_id, uploader_id, title, file_url, file_type, release_at, prerequisite_id) values
  ('00000000-0000-4000-8000-000000000db1', '00000000-0000-4000-8000-000000000da1', '00000000-0000-4000-8000-000000000daa',
   'one.md', '00000000-0000-4000-8000-000000000da1/one.md', 'md', now() - interval '1 day', null),
  ('00000000-0000-4000-8000-000000000db2', '00000000-0000-4000-8000-000000000da1', '00000000-0000-4000-8000-000000000daa',
   'two.md', '00000000-0000-4000-8000-000000000da1/two.md', 'md', now() + interval '1 day', null),
  ('00000000-0000-4000-8000-000000000db3', '00000000-0000-4000-8000-000000000da1', '00000000-0000-4000-8000-000000000daa',
   'three.md', '00000000-0000-4000-8000-000000000da1/three.md', 'md', null, '00000000-0000-4000-8000-000000000db1');

create function pg_temp.drip_vec() returns extensions.vector(768) language sql as $$
  select ('[' || string_agg(case when n = 1 then '1' else '0' end, ',' order by n) || ']')::extensions.vector(768)
  from generate_series(1, 768) n
$$;
insert into public.material_chunks (group_id, material_id, chunk_index, content, embedding, embedding_model, page) values
  ('00000000-0000-4000-8000-000000000da1', '00000000-0000-4000-8000-000000000db1', 1, 'drip one', pg_temp.drip_vec(), 'drip-m', 3),
  ('00000000-0000-4000-8000-000000000da1', '00000000-0000-4000-8000-000000000db2', 1, 'drip two', pg_temp.drip_vec(), 'drip-m', null),
  ('00000000-0000-4000-8000-000000000da1', '00000000-0000-4000-8000-000000000db3', 1, 'drip three', pg_temp.drip_vec(), 'drip-m', null);
insert into storage.objects (bucket_id, name) values
  ('materials', '00000000-0000-4000-8000-000000000da1/one.md'),
  ('materials', '00000000-0000-4000-8000-000000000da1/two.md'),
  ('materials', '00000000-0000-4000-8000-000000000da1/three.md');

do $$
begin
  begin
    insert into public.materials (group_id, uploader_id, title, file_url, file_type, prerequisite_id) values
      ('00000000-0000-4000-8000-000000000da2', '00000000-0000-4000-8000-000000000daa', 'x.md',
       '00000000-0000-4000-8000-000000000da2/x.md', 'md', '00000000-0000-4000-8000-000000000db1');
    raise exception 'FAIL prerequisite from another group accepted';
  exception when foreign_key_violation then
    raise notice 'ok   prerequisite must be in the same group';
  end;
  begin
    update public.materials set prerequisite_id = id where id = '00000000-0000-4000-8000-000000000db1';
    raise exception 'FAIL material is its own prerequisite';
  exception when check_violation then
    raise notice 'ok   material cannot be its own prerequisite';
  end;
end $$;

-- Rows the caller can read, as 'one,three' style lists (stable order by title).
create function pg_temp.drip_seen() returns text language sql as $$
  select concat_ws(' | ',
    (select string_agg(title, ',' order by title) from public.materials
      where group_id = '00000000-0000-4000-8000-000000000da1'),
    (select string_agg(content, ',' order by content) from public.material_chunks
      where group_id = '00000000-0000-4000-8000-000000000da1'),
    (select string_agg(split_part(name, '/', 2), ',' order by name) from storage.objects
      where bucket_id = 'materials' and name like '00000000-0000-4000-8000-000000000da1/%'),
    (select string_agg(content, ',' order by content)
      from public.match_chunks('00000000-0000-4000-8000-000000000da1', pg_temp.drip_vec()::text, 'drip-m', 20)))
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000dab","role":"authenticated"}';
do $$
declare got text := pg_temp.drip_seen();
begin
  if got is distinct from 'one.md | drip one | one.md | drip one' then raise exception 'FAIL student before completion sees %', got; end if;
  raise notice 'ok   student sees only the released material without prerequisite (rows, chunks, storage, match_chunks)';
  if public.material_visible('00000000-0000-4000-8000-000000000db2') then raise exception 'FAIL unreleased material visible'; end if;
  begin
    insert into public.material_completions (material_id, group_id, student_id) values
      ('00000000-0000-4000-8000-000000000db1', '00000000-0000-4000-8000-000000000da1', '00000000-0000-4000-8000-000000000dab');
    raise exception 'FAIL student can write completions';
  exception when insufficient_privilege then
    raise notice 'ok   student cannot write completions';
  end;
end $$;
reset role;

set local role service_role;
insert into public.material_completions (material_id, group_id, student_id) values
  ('00000000-0000-4000-8000-000000000db1', '00000000-0000-4000-8000-000000000da1', '00000000-0000-4000-8000-000000000dab');
reset role;

set local role authenticated;
do $$
declare got text := pg_temp.drip_seen();
begin
  if got is distinct from 'one.md,three.md | drip one,drip three | one.md,three.md | drip one,drip three' then
    raise exception 'FAIL student after completion sees %', got;
  end if;
  if (select count(*) from public.material_completions) <> 1 then raise exception 'FAIL student does not read own completion'; end if;
  raise notice 'ok   completing the prerequisite unlocks it; the future release stays hidden';
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000daa","role":"authenticated"}';
do $$
declare got text := pg_temp.drip_seen();
begin
  if got is distinct from 'one.md,three.md,two.md | drip one,drip three,drip two | one.md,three.md,two.md | drip one,drip three,drip two' then
    raise exception 'FAIL teacher sees %', got;
  end if;
  if (select count(*) from public.material_completions) <> 1 then raise exception 'FAIL teacher does not read completions'; end if;
  raise notice 'ok   teacher sees every material and the completions of the group';
end $$;
reset role;

-- No user (as a service_role server call would be): RLS is bypassed here, so only match_chunks' own filter applies.
set local request.jwt.claims = '{"role":"service_role"}';
do $$
begin
  if (select count(*) from public.match_chunks('00000000-0000-4000-8000-000000000da1', pg_temp.drip_vec()::text, 'drip-m', 20)) <> 0 then
    raise exception 'FAIL match_chunks without a user returns chunks';
  end if;
  raise notice 'ok   match_chunks without a user returns 0 rows';
end $$;

-- PATCH /api/materials runs as service_role: these two columns, nothing else.
do $$
begin
  if not (has_column_privilege('service_role', 'public.materials', 'release_at', 'update')
    and has_column_privilege('service_role', 'public.materials', 'prerequisite_id', 'update')) then
    raise exception 'FAIL the server cannot save the opening date or the prerequisite';
  end if;
  if has_column_privilege('service_role', 'public.materials', 'group_id', 'update')
    or has_column_privilege('authenticated', 'public.materials', 'release_at', 'update') then
    raise exception 'FAIL update on materials is granted too widely';
  end if;
  raise notice 'ok   only the server updates the opening date and the prerequisite';
end $$;

rollback;
