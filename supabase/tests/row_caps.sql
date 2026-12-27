-- Red-team round 3: limits on rows and sizes, and no reuse of a deleted class id. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000e0a', 'rc-teacher@example.test', jsonb_build_object('role', 'teacher', 'full_name', repeat('x', 5000)));
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000e0a', 'RC');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000e0a","role":"authenticated"}';
do $$
declare
  t uuid := '00000000-0000-4000-8000-000000000e0a';
  g uuid := '00000000-0000-4000-8000-000000000e01';
  q jsonb := '[{"question_type":"short_answer","prompt":"Q","correct_answer":"a","points":1}]';
  n integer := 0;
begin
  if (select char_length(full_name) from public.profiles where id = t) <> 100 then raise exception 'FAIL a long name is not cut'; end if;
  begin
    insert into public.groups (id, teacher_id, name) values (gen_random_uuid(), t, 'x');
    raise exception 'FAIL a teacher chose the id of a class';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok   names are cut and class ids are chosen by the database';
  begin
    for i in 1..101 loop
      insert into public.groups (teacher_id, name) values (t, 'c' || i);
      n := i;
    end loop;
    raise exception 'FAIL 102 classes accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  if n <> 99 then raise exception 'FAIL classes stopped after %', n; end if;
  begin
    insert into public.aims (group_id, title, start_date, end_date, target_tests)
    select g, 'a' || i, current_date, current_date, 1 from generate_series(1, 301) i;
    raise exception 'FAIL 301 aims accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  insert into public.aims (group_id, title, start_date, end_date, target_tests)
  select g, 'a' || i, current_date, current_date, 1 from generate_series(1, 300) i;
  raise notice 'ok   classes and aims are capped, also inside one statement';
  for i in 1..40 loop
    perform public.create_test_with_questions(g, 'T', '', null, null, false, q);
  end loop;
  begin
    perform public.create_test_with_questions(g, 'T', '', null, null, false, q);
    raise exception 'FAIL 41 tests in a day accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    perform public.create_test_with_questions(g, 'T', '', null, null, false, jsonb_set(q, '{0,extra}', to_jsonb(repeat('x', 500001))));
    raise exception 'FAIL a test of 500 KB accepted';
  exception when raise_exception then
    if sqlerrm not like '%quá dài%' then raise; end if;
  end;
  raise notice 'ok   tests are capped per day and in size';
end $$;
reset role;

rollback;
