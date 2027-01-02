-- M9-02c: a student reads only their own student_memory row while an active member; nobody writes it directly; it goes with
-- the account and the class. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000022aa', 'sm-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000022ab', 'sm-student-a@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000022ac', 'sm-student-b@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000022a1', '00000000-0000-4000-8000-0000000022aa', 'SM');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000022a1', '00000000-0000-4000-8000-0000000022ab'),
  ('00000000-0000-4000-8000-0000000022a1', '00000000-0000-4000-8000-0000000022ac');

set local role service_role;
insert into public.student_memory (group_id, student_id, explain_style) values
  ('00000000-0000-4000-8000-0000000022a1', '00000000-0000-4000-8000-0000000022ab', 'short'),
  ('00000000-0000-4000-8000-0000000022a1', '00000000-0000-4000-8000-0000000022ac', 'examples');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000022ab","role":"authenticated"}';
do $$
begin
  if (select string_agg(explain_style, ',') from public.student_memory) is distinct from 'short' then raise exception 'FAIL student A sees more or less than own row'; end if;
  raise notice 'ok   student reads only their own row';
  begin
    insert into public.student_memory (group_id, student_id) values ('00000000-0000-4000-8000-0000000022a1', '00000000-0000-4000-8000-0000000022ab');
    raise exception 'FAIL student can insert';
  exception when insufficient_privilege then raise notice 'ok   student cannot insert';
  end;
  begin
    update public.student_memory set weak_points = '[]';
    raise exception 'FAIL student can update';
  exception when insufficient_privilege then raise notice 'ok   student cannot update';
  end;
  begin
    delete from public.student_memory;
    raise exception 'FAIL student can delete';
  exception when insufficient_privilege then raise notice 'ok   student cannot delete';
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000022aa","role":"authenticated"}';
do $$
begin
  if exists (select 1 from public.student_memory) then raise exception 'FAIL teacher reads memory'; end if;
  raise notice 'ok   teacher reads nothing';
end $$;
reset role;

update public.memberships set status = 'removed' where student_id = '00000000-0000-4000-8000-0000000022ab';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000022ab","role":"authenticated"}';
do $$
begin
  if exists (select 1 from public.student_memory) then raise exception 'FAIL removed student reads memory'; end if;
  raise notice 'ok   removed student reads nothing';
end $$;
reset role;

delete from auth.users where id = '00000000-0000-4000-8000-0000000022ab';
do $$
begin
  if (select count(*) from public.student_memory where group_id = '00000000-0000-4000-8000-0000000022a1') <> 1 then raise exception 'FAIL row outlives the account'; end if;
  raise notice 'ok   deleting the account deletes its row';
end $$;
delete from public.groups where id = '00000000-0000-4000-8000-0000000022a1';
do $$
begin
  if exists (select 1 from public.student_memory where group_id = '00000000-0000-4000-8000-0000000022a1') then raise exception 'FAIL row outlives the class'; end if;
  raise notice 'ok   deleting the class deletes its rows';
end $$;

rollback;
