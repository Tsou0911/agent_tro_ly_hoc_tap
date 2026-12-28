-- AUD-04: only the server uploads to materials and exam-audio; storage_quota_left (100 MB per teacher over all their groups
-- and both buckets, at least 64 KiB per file) is for the server only; teachers still read both
-- and delete exam audio; material files go only through the server (write_limits.sql). Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000e0a', 'quota-a@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-000000000e0b', 'quota-b@example.test', '{"role":"teacher"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-000000000ea1', '00000000-0000-4000-8000-000000000e0a', 'Quota A1'),
  ('00000000-0000-4000-8000-000000000ea2', '00000000-0000-4000-8000-000000000e0a', 'Quota A2'),
  ('00000000-0000-4000-8000-000000000eb1', '00000000-0000-4000-8000-000000000e0b', 'Quota B');

-- Whether p_bytes more fit for the teacher of the group.
create function pg_temp.fits(p_group text, p_bytes bigint) returns boolean language sql as $$
  select public.storage_quota_left(p_group::uuid, p_bytes)
$$;

set local role service_role;
do $$
declare
  a1 text := '00000000-0000-4000-8000-000000000ea1';
  a2 text := '00000000-0000-4000-8000-000000000ea2';
  b text := '00000000-0000-4000-8000-000000000eb1';
begin
  if not pg_temp.fits(a1, 104857600) or pg_temp.fits(a1, 104857601) then raise exception 'FAIL empty teacher'; end if;
  -- 60 MB + 30 MB over two groups and two buckets leaves 10 MB.
  insert into storage.objects (bucket_id, name, metadata) values
    ('materials', a1 || '/big.pdf', '{"size":62914560}'),
    ('exam-audio', a2 || '/big.mp3', '{"size":31457280}');
  if not (pg_temp.fits(a1, 10485760) and pg_temp.fits(a2, 10485760)) or pg_temp.fits(a1, 10485761) or pg_temp.fits(a2, 10485761) then
    raise exception 'FAIL size of the new file or sum over groups and buckets';
  end if;
  raise notice 'ok   the new file counts, over every group and both buckets';

  -- Five files that count as 64 KiB each; other folders and other buckets do not count.
  insert into storage.objects (bucket_id, name, metadata) values
    ('materials', a1 || '/null.pdf', null),
    ('materials', a1 || '/none.pdf', '{}'),
    ('materials', a1 || '/text.pdf', '{"size":"abc"}'),
    ('materials', a1 || '/negative.pdf', '{"size":-5}'),
    ('materials', a1 || '/tiny.txt', '{"size":1}'),
    ('materials', 'not-a-group/x.pdf', '{"size":999999999}'),
    ('exam-recordings', a1 || '/r.webm', '{"size":999999999}');
  if not pg_temp.fits(a1, 10485760 - 5 * 65536) or pg_temp.fits(a1, 10485760 - 5 * 65536 + 1) then raise exception 'FAIL minimum per file'; end if;
  raise notice 'ok   small files and files without a usable size count as 64 KiB';

  insert into storage.objects (bucket_id, name, metadata)
  values ('materials', a1 || '/fill.pdf', jsonb_build_object('size', 10485760 - 6 * 65536 + 1));
  if pg_temp.fits(a2, 1) or pg_temp.fits(a2, 0) or pg_temp.fits(a2, null) then raise exception 'FAIL a tiny file fits in less than 64 KiB'; end if;
  if not pg_temp.fits(b, 104857600) then raise exception 'FAIL another teacher is affected'; end if;
  if pg_temp.fits(gen_random_uuid()::text, 1) then raise exception 'FAIL unknown group'; end if;
  raise notice 'ok   a full teacher is refused, another teacher is not affected';
end $$;
reset role;

create function pg_temp.upload(p_bucket text, p_name text) returns text language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, metadata) values (p_bucket, p_name, '{"size":1}');
  return 'stored';
exception when insufficient_privilege then return 'refused';
end $$;

set local role authenticated;
do $$
declare
  a1 text := '00000000-0000-4000-8000-000000000ea1/';
  b text := '00000000-0000-4000-8000-000000000eb1/';
  bucket text;
  n integer;
begin
  -- B has free space and still cannot upload with their own token, nor rename or replace a file.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000e0b","role":"authenticated"}', true);
  foreach bucket in array array['materials', 'exam-audio'] loop
    if pg_temp.upload(bucket, b || 'own.mp3') <> 'refused' then raise exception 'FAIL teacher token can upload to %', bucket; end if;
  end loop;
  if (select count(*) from storage.objects where name like a1 || '%') <> 0 then raise exception 'FAIL reads another teacher''s files'; end if;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000e0a","role":"authenticated"}', true);
  update storage.objects set name = a1 || 'renamed.pdf' where name = a1 || 'big.pdf';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL teacher token can change a file'; end if;
  raise notice 'ok   a teacher''s own token cannot upload to or change either bucket';

  if (select count(*) from storage.objects where name in (a1 || 'big.pdf', '00000000-0000-4000-8000-000000000ea2/big.mp3')) <> 2 then
    raise exception 'FAIL teacher cannot read';
  end if;
  -- Supabase refuses direct deletes; the Storage API sets this flag before it deletes under the same RLS.
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where name in (a1 || 'big.pdf', '00000000-0000-4000-8000-000000000ea2/big.mp3');
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL a teacher must delete exam audio only, deleted %', n; end if;
  raise notice 'ok   a full teacher still reads both buckets and deletes exam audio';
end $$;
reset role;

set local role service_role;
do $$
begin
  delete from storage.objects where name = '00000000-0000-4000-8000-000000000ea1/big.pdf';
  if not pg_temp.fits('00000000-0000-4000-8000-000000000ea1', 62914560) then raise exception 'FAIL deleting frees no space'; end if;
  raise notice 'ok   deleting frees space';
end $$;
reset role;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if has_function_privilege(r, 'public.storage_quota_left(uuid, bigint)', 'execute') then raise exception 'FAIL % can call storage_quota_left', r; end if;
  end loop;
  raise notice 'ok   anon and authenticated cannot call storage_quota_left';
end $$;

rollback;
