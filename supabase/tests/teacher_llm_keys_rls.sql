-- C-13 RLS checks (AC3–AC6). Local Supabase only; everything is rolled back.
-- Get-Content supabase/tests/teacher_llm_keys_rls.sql | docker exec -i <db-container> psql -U postgres -v ON_ERROR_STOP=1
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-00000000000a', 'rls-teacher-a@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-00000000000b', 'rls-teacher-b@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-00000000000c', 'rls-student-s@example.test', '{"role":"student"}');

insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000000a', 'RLS A'),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-00000000000b', 'RLS B');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000000c');

insert into public.teacher_llm_settings
  (teacher_id, preset, base_url, model_smart, model_fast, key_ciphertext, key_iv, key_tag, key_version, key_last4)
values
  ('00000000-0000-4000-8000-00000000000a', 'groq', 'https://api.groq.com/openai/v1', 'm-smart', 'm-fast',
   'q8m1AAAA', '3nE0bW1hZ2ljMTIz', 'r0Zl0Yb8m2yXn6wq1c9dAA==', 1, 'x9Qa');

insert into public.llm_usage (group_id, day, source, calls) values
  ('00000000-0000-4000-8000-0000000000a1', current_date, 'teacher', 3),
  ('00000000-0000-4000-8000-0000000000b1', current_date, 'teacher', 5);

-- Runs one statement and requires SQLSTATE 42501 (insufficient_privilege).
create function pg_temp.expect_denied(label text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  raise exception 'FAIL %: statement was allowed', label;
exception when insufficient_privilege then
  raise notice 'ok   %', label;
end $$;

create function pg_temp.expect_check(label text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  raise exception 'FAIL %: CHECK accepted the row', label;
exception when check_violation then
  raise notice 'ok   %', label;
end $$;

grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

-- AC3: teacher A (owner of the row) cannot touch teacher_llm_settings at all.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select pg_temp.expect_denied('AC3 select', 'select * from public.teacher_llm_settings');
select pg_temp.expect_denied('AC3 insert', $q$insert into public.teacher_llm_settings (teacher_id) values ('00000000-0000-4000-8000-00000000000a')$q$);
select pg_temp.expect_denied('AC3 update', $q$update public.teacher_llm_settings set status = 'ok'$q$);
select pg_temp.expect_denied('AC3 delete', 'delete from public.teacher_llm_settings');

-- AC5: teacher A sees only own group's usage and cannot write it.
do $$
declare own integer; other integer;
begin
  select count(*) into own from public.llm_usage where group_id = '00000000-0000-4000-8000-0000000000a1';
  select count(*) into other from public.llm_usage where group_id = '00000000-0000-4000-8000-0000000000b1';
  if own <> 1 or other <> 0 then raise exception 'FAIL AC5 teacher A read own=% other=%', own, other; end if;
  raise notice 'ok   AC5 teacher A reads only own group';
end $$;
select pg_temp.expect_denied('AC5 teacher insert', $q$insert into public.llm_usage (group_id, day, source) values ('00000000-0000-4000-8000-0000000000a1', current_date + 1, 'trial')$q$);
select pg_temp.expect_denied('AC5 teacher update', 'update public.llm_usage set calls = 0');

-- AC5: student S reads nothing and cannot write.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.llm_usage) <> 0 then raise exception 'FAIL AC5 student reads llm_usage'; end if;
  raise notice 'ok   AC5 student reads 0 rows';
end $$;
select pg_temp.expect_denied('AC5 student update', 'update public.llm_usage set calls = 0');
select pg_temp.expect_denied('AC3 student select keys', 'select * from public.teacher_llm_settings');

-- AC4: anon is denied; service_role reads the row postgres inserted.
reset role;
set local role anon;
select pg_temp.expect_denied('AC4 anon select', 'select * from public.teacher_llm_settings');
select pg_temp.expect_denied('AC4 anon usage', 'select * from public.llm_usage');
reset role;
set local role service_role;
do $$
begin
  if (select count(*) from public.teacher_llm_settings) <> 1 then raise exception 'FAIL AC4 service_role cannot read'; end if;
  raise notice 'ok   AC4 service_role reads keys';
end $$;
reset role;

-- AC6: CHECK constraints reject bad rows.
select pg_temp.expect_check('AC6 http base_url', $q$insert into public.teacher_llm_settings
  (teacher_id, preset, base_url, model_smart, model_fast, key_ciphertext, key_iv, key_tag, key_version, key_last4)
  values ('00000000-0000-4000-8000-00000000000b', 'groq', 'http://api.groq.com/v1', 's', 'f', 'AAAA', '3nE0bW1hZ2ljMTIz', 'r0Zl0Yb8m2yXn6wq1c9dAA==', 1, 'x')$q$);
select pg_temp.expect_check('AC6 short key_iv', $q$insert into public.teacher_llm_settings
  (teacher_id, preset, base_url, model_smart, model_fast, key_ciphertext, key_iv, key_tag, key_version, key_last4)
  values ('00000000-0000-4000-8000-00000000000b', 'groq', 'https://api.groq.com/v1', 's', 'f', 'AAAA', 'AAAA', 'r0Zl0Yb8m2yXn6wq1c9dAA==', 1, 'x')$q$);
select pg_temp.expect_check('AC6 bad status', $q$insert into public.teacher_llm_settings
  (teacher_id, preset, base_url, model_smart, model_fast, key_ciphertext, key_iv, key_tag, key_version, key_last4, status)
  values ('00000000-0000-4000-8000-00000000000b', 'groq', 'https://api.groq.com/v1', 's', 'f', 'AAAA', '3nE0bW1hZ2ljMTIz', 'r0Zl0Yb8m2yXn6wq1c9dAA==', 1, 'x', 'foo')$q$);

select 'ALL C-13 RLS CHECKS PASSED' as result;
rollback;
