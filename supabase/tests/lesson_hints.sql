-- M9-02b: who reads and writes lesson_hints. A question hint opens only when the student's test is over. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000021aa', 'lh-teacher-a@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000021ab', 'lh-teacher-b@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000021ac', 'lh-student@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000021ad', 'lh-outsider@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000021ae', 'lh-pending@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021aa', 'LH A'),
  ('00000000-0000-4000-8000-0000000021a2', '00000000-0000-4000-8000-0000000021ab', 'LH B');
insert into public.memberships (group_id, student_id, status) values
  ('00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021ac', 'active'),
  ('00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021ae', 'pending');
insert into public.materials (id, group_id, uploader_id, title, file_url, file_type, release_at) values
  ('00000000-0000-4000-8000-0000000021b1', '00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021aa', 'open', '00000000-0000-4000-8000-0000000021a1/a.md', 'md', null),
  ('00000000-0000-4000-8000-0000000021b2', '00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021aa', 'later', '00000000-0000-4000-8000-0000000021a1/b.md', 'md', now() + interval '1 day'),
  ('00000000-0000-4000-8000-0000000021b3', '00000000-0000-4000-8000-0000000021a2', '00000000-0000-4000-8000-0000000021ab', 'other', '00000000-0000-4000-8000-0000000021a2/c.md', 'md', null);
insert into public.tests (id, group_id, creator_id, title, due_date, is_published, lockdown, time_limit_mins) values
  ('00000000-0000-4000-8000-0000000021c1', '00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021aa', 'T', now() - interval '1 hour', true, 'off', 30),
  ('00000000-0000-4000-8000-0000000021c2', '00000000-0000-4000-8000-0000000021a2', '00000000-0000-4000-8000-0000000021ab', 'T B', now() - interval '1 hour', true, 'off', 30);
insert into public.test_questions (id, test_id, order_index, question_type, prompt, options, correct_answer, points) values
  ('00000000-0000-4000-8000-0000000021d1', '00000000-0000-4000-8000-0000000021c1', 1, 'mcq', 'Pick', '["a","b"]', 'a', 1),
  ('00000000-0000-4000-8000-0000000021d2', '00000000-0000-4000-8000-0000000021c2', 1, 'mcq', 'Pick', '["a","b"]', 'a', 1);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000021aa","role":"authenticated"}';
insert into public.lesson_hints (group_id, author_id, material_id, question_id, body) values
  ('00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021aa', null, null, 'class'),
  ('00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021aa', '00000000-0000-4000-8000-0000000021b1', null, 'open'),
  ('00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021aa', '00000000-0000-4000-8000-0000000021b2', null, 'later'),
  ('00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021aa', null, '00000000-0000-4000-8000-0000000021d1', 'question');
create function pg_temp.seen() returns text language sql as $$ select coalesce(string_agg(h.body, ',' order by h.body), '') from public.lesson_hints h $$;
do $$
begin
  if pg_temp.seen() <> 'class,later,open,question' then raise exception 'FAIL teacher sees %', pg_temp.seen(); end if;
  begin
    insert into public.lesson_hints (group_id, author_id, question_id, body) values
      ('00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021aa', '00000000-0000-4000-8000-0000000021d2', 'x');
    raise exception 'FAIL hint on a question of another class';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.lesson_hints (group_id, author_id, material_id, body) values
      ('00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021aa', '00000000-0000-4000-8000-0000000021b3', 'x');
    raise exception 'FAIL hint on a material of another class';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.lesson_hints (group_id, author_id, body) values
      ('00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021ab', 'x');
    raise exception 'FAIL hint in the name of someone else';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.lesson_hints set body = 'x';
    raise exception 'FAIL update allowed';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok   a teacher adds hints to their own class, material and question only, and cannot rewrite them';
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000021ab","role":"authenticated"}';
do $$
declare
  removed integer;
begin
  if pg_temp.seen() <> '' then raise exception 'FAIL another teacher reads %', pg_temp.seen(); end if;
  delete from public.lesson_hints;
  get diagnostics removed = row_count;
  if removed <> 0 then raise exception 'FAIL another teacher deleted %', removed; end if;
  begin
    insert into public.lesson_hints (group_id, author_id, body) values
      ('00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021ab', 'x');
    raise exception 'FAIL another teacher can add';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok   another teacher reads, adds and deletes nothing';
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000021ac","role":"authenticated"}';
do $$
declare
  removed integer;
begin
  if pg_temp.seen() <> 'class,open' then raise exception 'FAIL student without an attempt sees %', pg_temp.seen(); end if;
  raise notice 'ok   before the test: class and open material hints only';
  delete from public.lesson_hints;
  get diagnostics removed = row_count;
  if removed <> 0 then raise exception 'FAIL student deleted %', removed; end if;
  begin
    insert into public.lesson_hints (group_id, author_id, body) values
      ('00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021ac', 'x');
    raise exception 'FAIL student can add';
  exception when insufficient_privilege then null;
  end;
  raise notice 'ok   a student cannot add or delete';
end $$;
reset role;

create function pg_temp.expect(p_label text, p_want text) returns void language plpgsql as $$
begin
  if pg_temp.seen() <> p_want then raise exception 'FAIL %: sees %', p_label, pg_temp.seen(); end if;
  raise notice 'ok   %', p_label;
end $$;
insert into public.test_attempts (test_id, student_id, answers, auto_score, status) values
  ('00000000-0000-4000-8000-0000000021c1', '00000000-0000-4000-8000-0000000021ac', '{}', 0, 'submitted');
set local role authenticated;
select pg_temp.expect('submitted, not graded: no question hint', 'class,open');
reset role;
update public.test_attempts set status = 'graded' where test_id = '00000000-0000-4000-8000-0000000021c1';
update public.tests set due_date = now() + interval '1 hour' where id = '00000000-0000-4000-8000-0000000021c1';
set local role authenticated;
select pg_temp.expect('graded, not past the due date: no question hint', 'class,open');
reset role;
update public.tests set due_date = null where id = '00000000-0000-4000-8000-0000000021c1';
set local role authenticated;
select pg_temp.expect('no due date: no question hint', 'class,open');
reset role;
update public.tests set due_date = now() - interval '1 hour' where id = '00000000-0000-4000-8000-0000000021c1';
set local role authenticated;
select pg_temp.expect('graded and past the due date: the question hint opens', 'class,open,question');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000021ad","role":"authenticated"}';
select pg_temp.expect('a student outside the class sees nothing', '');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000021ae","role":"authenticated"}';
select pg_temp.expect('a pending student sees nothing', '');
reset role;
insert into public.tests (id, group_id, creator_id, title, is_published, lockdown, time_limit_mins) values
  ('00000000-0000-4000-8000-0000000021c3', '00000000-0000-4000-8000-0000000021a1', '00000000-0000-4000-8000-0000000021aa', 'Now', true, 'off', 30);
insert into public.exam_sessions (test_id, student_id, status, client_kind, order_seed, started_at, deadline) values
  ('00000000-0000-4000-8000-0000000021c3', '00000000-0000-4000-8000-0000000021ac', 'active', 'web', 1, now(), now() + interval '30 minutes');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000021ac","role":"authenticated"}';
select pg_temp.expect('during an exam no hint at all', '');
reset role;

rollback;
