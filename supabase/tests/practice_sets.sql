-- M9-03 B (AC11): practice_sets RLS and column-level grant (answers hidden from every authenticated user;
-- draft, unreleased material, other class, and active exam hidden from students; direct writes denied). Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000ea1', 'ps-teacher-a@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-000000000ea2', 'ps-teacher-b@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-000000000eb1', 'ps-student-in@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-000000000eb2', 'ps-student-out@example.test', '{"role":"student"}');

insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-000000000ec1', '00000000-0000-4000-8000-000000000ea1', 'Class A'),
  ('00000000-0000-4000-8000-000000000ec2', '00000000-0000-4000-8000-000000000ea2', 'Class B');

insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-000000000ec1', '00000000-0000-4000-8000-000000000eb1');

-- ed1 released, ed2 scheduled for tomorrow.
insert into public.materials (id, group_id, uploader_id, title, file_url, file_type, release_at) values
  ('00000000-0000-4000-8000-000000000ed1', '00000000-0000-4000-8000-000000000ec1', '00000000-0000-4000-8000-000000000ea1',
   'open.md', '00000000-0000-4000-8000-000000000ec1/open.md', 'md', now() - interval '1 hour'),
  ('00000000-0000-4000-8000-000000000ed2', '00000000-0000-4000-8000-000000000ec1', '00000000-0000-4000-8000-000000000ea1',
   'later.md', '00000000-0000-4000-8000-000000000ec1/later.md', 'md', now() + interval '1 day');

-- Three sets: published on open material, draft on open material, published on scheduled material.
insert into public.practice_sets (group_id, material_id, kind, status, items, answers) values
  ('00000000-0000-4000-8000-000000000ec1', '00000000-0000-4000-8000-000000000ed1', 'questions', 'published',
   '[{"id":"q1","question_type":"short_answer","prompt":"Q?","options":[],"chunk_index":1}]'::jsonb,
   '{"q1":"secret"}'::jsonb),
  ('00000000-0000-4000-8000-000000000ec1', '00000000-0000-4000-8000-000000000ed1', 'keywords', 'draft',
   '[{"id":"k1","term":"glass","meaning_vi":"thủy tinh","chunk_index":1}]'::jsonb,
   '{}'::jsonb),
  ('00000000-0000-4000-8000-000000000ec1', '00000000-0000-4000-8000-000000000ed2', 'questions', 'published',
   '[{"id":"q2","question_type":"short_answer","prompt":"Later?","options":[],"chunk_index":1}]'::jsonb,
   '{"q2":"hidden"}'::jsonb);

-- Active student sees only published set of released material; cannot select answers; cannot write.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000eb1","role":"authenticated"}';
do $$
declare n int;
begin
  select count(*) into n from public.practice_sets;
  if n <> 1 then raise exception 'FAIL student sees % sets, expected 1', n; end if;
  raise notice 'ok   student sees only published set on released material';

  begin
    perform answers from public.practice_sets limit 1;
    raise exception 'FAIL student could select answers column';
  exception when insufficient_privilege then
    raise notice 'ok   answers column denied to student';
  end;

  begin
    insert into public.practice_sets (group_id, material_id, kind) values
      ('00000000-0000-4000-8000-000000000ec1', '00000000-0000-4000-8000-000000000ed2', 'keywords');
    raise exception 'FAIL student could insert practice_sets';
  exception when insufficient_privilege then
    raise notice 'ok   student cannot insert practice_sets';
  end;
end $$;

-- Student outside class sees 0 sets.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000eb2","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.practice_sets) <> 0 then raise exception 'FAIL outsider sees practice_sets'; end if;
  raise notice 'ok   outsider student sees 0 sets';
end $$;

-- Teacher A sees all 3 sets (including draft and scheduled) via non-answer columns, but still cannot select answers directly.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000ea1","role":"authenticated"}';
do $$
declare n int;
begin
  select count(*) into n from public.practice_sets;
  if n <> 3 then raise exception 'FAIL teacher A sees % sets, expected 3', n; end if;
  raise notice 'ok   teacher A sees all sets of own class';

  begin
    perform answers from public.practice_sets limit 1;
    raise exception 'FAIL authenticated teacher could select answers directly';
  exception when insufficient_privilege then
    raise notice 'ok   answers column denied to authenticated teacher (server uses service_role)';
  end;
end $$;

-- Teacher B (other class) sees 0 sets.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000ea2","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.practice_sets) <> 0 then raise exception 'FAIL teacher B sees Class A sets'; end if;
  raise notice 'ok   teacher B sees 0 sets of Class A';
end $$;
reset role;

-- During an active exam session, student A sees 0 sets (material_visible enforces active_test_lock).
insert into public.tests (id, group_id, creator_id, title, is_published) values
  ('00000000-0000-4000-8000-000000000ef1', '00000000-0000-4000-8000-000000000ec1', '00000000-0000-4000-8000-000000000ea1', 'Exam', true);
insert into public.exam_sessions (test_id, student_id, status, client_kind, order_seed, started_at, deadline) values
  ('00000000-0000-4000-8000-000000000ef1', '00000000-0000-4000-8000-000000000eb1', 'active', 'web', 1, now(), now() + interval '1 hour');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000eb1","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.practice_sets) <> 0 then raise exception 'FAIL student sees practice_sets during active exam'; end if;
  raise notice 'ok   active exam hides practice_sets from student';
end $$;
reset role;

-- service_role can read answers.
set local role service_role;
do $$
declare got text;
begin
  select answers ->> 'q1' into got from public.practice_sets
  where material_id = '00000000-0000-4000-8000-000000000ed1' and kind = 'questions';
  if got is distinct from 'secret' then raise exception 'FAIL service_role got %', got; end if;
  raise notice 'ok   service_role reads answers';
end $$;
reset role;

rollback;
