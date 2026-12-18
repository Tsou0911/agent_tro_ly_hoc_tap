-- P1-01: match_chunks follows material_chunks RLS and the embedding model; only service_role stores embeddings. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000005aa', 've-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000005ab', 've-student@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000005ac', 've-outsider@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000005a1', '00000000-0000-4000-8000-0000000005aa', 'VE');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000005a1', '00000000-0000-4000-8000-0000000005ab');
insert into public.materials (id, group_id, uploader_id, title, file_url, file_type) values
  ('00000000-0000-4000-8000-0000000005b1', '00000000-0000-4000-8000-0000000005a1', '00000000-0000-4000-8000-0000000005aa', 'v.md', '00000000-0000-4000-8000-0000000005a1/v.md', 'md');
insert into public.material_chunks (group_id, material_id, chunk_index, content) values
  ('00000000-0000-4000-8000-0000000005a1', '00000000-0000-4000-8000-0000000005b1', 1, 'present perfect'),
  ('00000000-0000-4000-8000-0000000005a1', '00000000-0000-4000-8000-0000000005b1', 2, 'travel vocabulary'),
  ('00000000-0000-4000-8000-0000000005a1', '00000000-0000-4000-8000-0000000005b1', 3, 'not embedded');

-- unit(i): a 768-d one-hot vector as text.
create function pg_temp.unit(i integer) returns text language sql as $$
  select '[' || string_agg(case when n = i then '1' else '0' end, ',' order by n) || ']' from generate_series(1, 768) n
$$;

set local role service_role;
do $$
begin
  if public.save_chunk_embeddings('00000000-0000-4000-8000-0000000005b1', 'm1', array[pg_temp.unit(1), pg_temp.unit(2)]) <> 2 then
    raise exception 'FAIL save_chunk_embeddings count';
  end if;
  raise notice 'ok   service_role stores 2 embeddings';
end $$;
reset role;
update public.material_chunks set embedding = pg_temp.unit(1)::extensions.vector(768), embedding_model = 'm-old'
where material_id = '00000000-0000-4000-8000-0000000005b1' and chunk_index = 3;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000005ab","role":"authenticated"}';
do $$
declare got text;
begin
  select string_agg(content || ':' || round(similarity::numeric, 2), ',' order by similarity desc) into got
  from public.match_chunks('00000000-0000-4000-8000-0000000005a1', pg_temp.unit(1), 'm1', 8);
  if got <> 'present perfect:1.00,travel vocabulary:0.00' then raise exception 'FAIL member match %', got; end if;
  raise notice 'ok   member gets m1 chunks ranked by similarity, other models skipped';
  begin
    perform public.save_chunk_embeddings('00000000-0000-4000-8000-0000000005b1', 'm1', array[pg_temp.unit(3)]);
    raise exception 'FAIL authenticated can store embeddings';
  exception when insufficient_privilege then
    raise notice 'ok   authenticated cannot store embeddings';
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000005ac","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.match_chunks('00000000-0000-4000-8000-0000000005a1', pg_temp.unit(1), 'm1', 8)) <> 0 then
    raise exception 'FAIL outsider sees chunks';
  end if;
  raise notice 'ok   outsider gets 0 rows';
end $$;
reset role;

rollback;
