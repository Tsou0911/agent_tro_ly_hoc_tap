-- S2-15: a student reads only their own vocabulary memory and cannot write it. Rolled back.
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000e01', 'vocab-a@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-000000000e02', 'vocab-b@example.test', '{"role":"student"}');
insert into public.knowledge_items (id, slug, language, level_system, display_level, kind, collection, title_vi, status, author_id, reviewed_by) values
  ('00000000-0000-4000-8000-000000000e11', 's2-15-word', 'en-US', 'CEFR', 'A1', 'vocab', 'TOEIC', 'word', 'verified', gen_random_uuid(), gen_random_uuid());
insert into public.vocab_memory (student_id, knowledge_item_id, box) values
  ('00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000e11', 2),
  ('00000000-0000-4000-8000-000000000e02', '00000000-0000-4000-8000-000000000e11', 3);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000e01","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select array_agg(box) from public.vocab_memory) is distinct from array[2::smallint] then raise exception 'FAIL reads the memory of others'; end if;
  begin
    update public.vocab_memory set box = 5;
    raise exception 'FAIL a student writes vocab_memory';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok   a student reads only their own vocabulary memory and cannot write it';
end $$;
reset role;
rollback;
