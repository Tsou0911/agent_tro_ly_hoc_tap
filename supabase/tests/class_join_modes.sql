-- M6-01: only 'active' memberships grant access; join_group honours lock, invite expiry and approval mode. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000061aa', 'jm-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000061af', 'jm-teacher-b@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000061ab', 'jm-active@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000061ac', 'jm-pending@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000061ad', 'jm-removed@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000061ae', 'jm-new@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name, join_code, join_mode, locked, invite_expires_at) values
  ('00000000-0000-4000-8000-000000006101', '00000000-0000-4000-8000-0000000061aa', 'JM auto', 'JMAUTO', 'auto', false, null),
  ('00000000-0000-4000-8000-000000006102', '00000000-0000-4000-8000-0000000061aa', 'JM approval', 'JMAPPR', 'approval', false, null),
  ('00000000-0000-4000-8000-000000006103', '00000000-0000-4000-8000-0000000061aa', 'JM locked', 'JMLOCK', 'auto', true, null),
  ('00000000-0000-4000-8000-000000006104', '00000000-0000-4000-8000-0000000061aa', 'JM expired', 'JMEXPD', 'auto', false, now() - interval '1 hour');
insert into public.memberships (group_id, student_id, status) values
  ('00000000-0000-4000-8000-000000006101', '00000000-0000-4000-8000-0000000061ab', 'active'),
  ('00000000-0000-4000-8000-000000006101', '00000000-0000-4000-8000-0000000061ac', 'pending'),
  ('00000000-0000-4000-8000-000000006101', '00000000-0000-4000-8000-0000000061ad', 'removed');
insert into public.aims (id, group_id, title, start_date, end_date, target_tests) values
  ('00000000-0000-4000-8000-0000000061d1', '00000000-0000-4000-8000-000000006101', 'JM aim', current_date - 1, current_date + 7, 1);
insert into public.materials (id, group_id, uploader_id, title, file_url, file_type) values
  ('00000000-0000-4000-8000-0000000061b1', '00000000-0000-4000-8000-000000006101', '00000000-0000-4000-8000-0000000061aa',
   'jm.md', '00000000-0000-4000-8000-000000006101/jm.md', 'md');
insert into public.material_chunks (group_id, material_id, chunk_index, content, embedding, embedding_model) values
  ('00000000-0000-4000-8000-000000006101', '00000000-0000-4000-8000-0000000061b1', 1, 'present perfect',
   ('[' || array_to_string(array_fill(1, array[768]), ',') || ']')::extensions.vector(768), 'jm');
insert into public.tests (id, group_id, creator_id, title, due_date, is_published) values
  ('00000000-0000-4000-8000-0000000061c1', '00000000-0000-4000-8000-000000006101', '00000000-0000-4000-8000-0000000061aa',
   'JM test', now() + interval '1 day', true);
insert into public.tutor_messages (group_id, student_id, role, content) values
  ('00000000-0000-4000-8000-000000006101', '00000000-0000-4000-8000-0000000061ac', 'user', 'pending question'),
  ('00000000-0000-4000-8000-000000006101', '00000000-0000-4000-8000-0000000061ad', 'user', 'removed question');

-- Pending (61ac) and removed (61ad) students see nothing of the class; the active student (61ab) sees everything.
create temporary table jm_seen (student text, groups int, memberships int, aims int, materials int, chunks int,
  matched int, tests int, tutor int, is_student boolean) on commit drop;
grant all on jm_seen to authenticated;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000061ab","role":"authenticated"}';
insert into jm_seen select 'active', (select count(*) from public.groups), (select count(*) from public.memberships),
  (select count(*) from public.aims), (select count(*) from public.materials), (select count(*) from public.material_chunks),
  (select count(*) from public.match_chunks('00000000-0000-4000-8000-000000006101',
    '[' || array_to_string(array_fill(1, array[768]), ',') || ']', 'jm', 8)),
  (select count(*) from public.tests), (select count(*) from public.tutor_messages),
  learning_private.is_group_student('00000000-0000-4000-8000-000000006101');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000061ac","role":"authenticated"}';
insert into jm_seen select 'pending', (select count(*) from public.groups), (select count(*) from public.memberships),
  (select count(*) from public.aims), (select count(*) from public.materials), (select count(*) from public.material_chunks),
  (select count(*) from public.match_chunks('00000000-0000-4000-8000-000000006101',
    '[' || array_to_string(array_fill(1, array[768]), ',') || ']', 'jm', 8)),
  (select count(*) from public.tests), (select count(*) from public.tutor_messages),
  learning_private.is_group_student('00000000-0000-4000-8000-000000006101');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000061ad","role":"authenticated"}';
insert into jm_seen select 'removed', (select count(*) from public.groups), (select count(*) from public.memberships),
  (select count(*) from public.aims), (select count(*) from public.materials), (select count(*) from public.material_chunks),
  (select count(*) from public.match_chunks('00000000-0000-4000-8000-000000006101',
    '[' || array_to_string(array_fill(1, array[768]), ',') || ']', 'jm', 8)),
  (select count(*) from public.tests), (select count(*) from public.tutor_messages),
  learning_private.is_group_student('00000000-0000-4000-8000-000000006101');
do $$
declare seen text;
begin
  select string_agg(format('%s:%s/%s/%s/%s/%s/%s/%s/%s/%s', student, groups, memberships, aims, materials, chunks,
    matched, tests, tutor, is_student), ' ' order by student) into seen from jm_seen;
  if seen <> 'active:1/1/1/1/1/1/1/0/true pending:0/0/0/0/0/0/0/0/false removed:0/0/0/0/0/0/0/0/false' then
    raise exception 'FAIL visibility %', seen;
  end if;
  raise notice 'ok   pending and removed students see no group, membership, aim, material, chunk, test or tutor history';
end $$;

-- Pending student: no test start, no progress, no escalation, no self-approval.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000061ac","role":"authenticated"}';
do $$
begin
  begin
    perform public.start_exam('00000000-0000-4000-8000-0000000061c1', 'web');
    raise exception 'FAIL pending student starts a test';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.group_aim_progress('00000000-0000-4000-8000-000000006101');
    raise exception 'FAIL pending student reads progress';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.escalations (group_id, student_id, question)
    values ('00000000-0000-4000-8000-000000006101', '00000000-0000-4000-8000-0000000061ac', 'help');
    raise exception 'FAIL pending student escalates';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.memberships set status = 'active' where student_id = '00000000-0000-4000-8000-0000000061ac';
    raise exception 'FAIL pending student approves itself';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok   pending student cannot start tests, read progress, escalate or approve itself';
end $$;

-- Teacher: progress lists only active students; names of active and pending students, not removed ones.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000061aa","role":"authenticated"}';
do $$
declare got text;
begin
  select string_agg(distinct right(student_id::text, 4), ',') into got
  from public.group_aim_progress('00000000-0000-4000-8000-000000006101');
  if got is distinct from '61ab' then raise exception 'FAIL progress students %', got; end if;
  select string_agg(right(id::text, 4), ',' order by id) into got from public.profiles where role = 'student';
  if got is distinct from '61ab,61ac' then raise exception 'FAIL teacher sees profiles %', got; end if;
  select string_agg(status, ',' order by status) into got from public.memberships
  where group_id = '00000000-0000-4000-8000-000000006101';
  if got is distinct from 'active,pending,removed' then raise exception 'FAIL teacher member list %', got; end if;
  raise notice 'ok   teacher: progress only for active, names for active + pending, member list with status';
end $$;

-- join_group: auto → active, approval → pending (stays pending), locked / expired refused, removed rejoins as pending.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000061ae","role":"authenticated"}';
do $$
declare
  gid uuid;
  st text;
begin
  select j.group_id, j.status into gid, st from public.join_group('jmauto') j;
  if gid <> '00000000-0000-4000-8000-000000006101' or st <> 'active' then raise exception 'FAIL auto join % %', gid, st; end if;
  select j.status into st from public.join_group('JMAPPR') j;
  if st <> 'pending' then raise exception 'FAIL approval join %', st; end if;
  select j.status into st from public.join_group('JMAPPR') j;
  if st <> 'pending' then raise exception 'FAIL approval rejoin %', st; end if;
  if exists (select 1 from public.groups where id = '00000000-0000-4000-8000-000000006102') then
    raise exception 'FAIL pending joiner sees the approval class';
  end if;
  begin
    perform public.join_group('JMLOCK');
    raise exception 'FAIL joined a locked class';
  exception when raise_exception then
    if sqlerrm <> 'class locked' then raise; end if;
  end;
  begin
    perform public.join_group('JMEXPD');
    raise exception 'FAIL joined with an expired link';
  exception when raise_exception then
    if sqlerrm <> 'invite expired' then raise; end if;
  end;
  begin
    perform public.join_group('ZZZZZZ');
    raise exception 'FAIL joined with an unknown code';
  exception when raise_exception then
    if sqlerrm <> 'invalid join code' then raise; end if;
  end;
  raise notice 'ok   auto → active, approval → pending, locked / expired / unknown refused with distinct errors';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000061ad","role":"authenticated"}';
do $$
declare st text;
begin
  select j.status into st from public.join_group('JMAUTO') j;
  if st <> 'pending' then raise exception 'FAIL removed student rejoined as %', st; end if;
  if learning_private.is_group_student('00000000-0000-4000-8000-000000006101') then
    raise exception 'FAIL removed student regained access';
  end if;
  raise notice 'ok   removed student rejoins an auto class as pending, without access';
end $$;

-- Settings: only the owning teacher updates them (and only the settings columns); a lock does not affect members.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000061af","role":"authenticated"}';
do $$
declare n integer;
begin
  update public.groups set locked = true where id = '00000000-0000-4000-8000-000000006101';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL other teacher changed settings'; end if;
  raise notice 'ok   other teacher cannot change settings';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000061ab","role":"authenticated"}';
do $$
declare n integer;
begin
  update public.groups set locked = true where id = '00000000-0000-4000-8000-000000006101';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL student changed settings'; end if;
  raise notice 'ok   student cannot change settings';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000061aa","role":"authenticated"}';
do $$
declare n integer;
begin
  update public.groups set locked = true, join_mode = 'approval', invite_expires_at = now() + interval '1 day'
  where id = '00000000-0000-4000-8000-000000006101';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL teacher cannot change settings'; end if;
  begin
    update public.groups set name = 'renamed' where id = '00000000-0000-4000-8000-000000006101';
    raise exception 'FAIL teacher updates a non-settings column';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok   owning teacher changes settings columns only';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000061ab","role":"authenticated"}';
do $$
declare st text;
begin
  select j.status into st from public.join_group('JMAUTO') j;
  if st <> 'active' then raise exception 'FAIL member re-entering a locked class got %', st; end if;
  raise notice 'ok   existing member re-entering a locked class stays active';
end $$;
reset role;

-- Approve through the server role (M6-02 route); the student then sees the class.
set local role service_role;
update public.memberships set status = 'active'
where group_id = '00000000-0000-4000-8000-000000006102' and student_id = '00000000-0000-4000-8000-0000000061ae';
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000061ae","role":"authenticated"}';
do $$
begin
  if not exists (select 1 from public.groups where id = '00000000-0000-4000-8000-000000006102') then
    raise exception 'FAIL approved student does not see the class';
  end if;
  raise notice 'ok   approved student sees the class';
end $$;
reset role;

rollback;
