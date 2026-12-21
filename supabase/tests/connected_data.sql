-- S2-01: student_annotations / knowledge_concepts / concept_links RLS, the 100-per-material cap and
-- student_class_overview. Students read only their own annotations of released material, nothing during an exam,
-- edges only to targets they can see; teachers never read annotations; nobody writes directly. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000005a1', 'cd-teacher-a@example.test', '{"role":"teacher","full_name":"Cô An"}'),
  ('00000000-0000-4000-8000-0000000005a2', 'cd-teacher-b@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000005b1', 'cd-student-1@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000005b2', 'cd-student-2@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000005b3', 'cd-student-out@example.test', '{"role":"student"}');
update public.profiles set full_name = 'Cô An' where id = '00000000-0000-4000-8000-0000000005a1';

insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005a1', 'Class A'),
  ('00000000-0000-4000-8000-0000000005c2', '00000000-0000-4000-8000-0000000005a2', 'Class B');

insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005b1'),
  ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005b2');

-- d1 released, d2 scheduled for tomorrow.
insert into public.materials (id, group_id, uploader_id, title, file_url, file_type, release_at) values
  ('00000000-0000-4000-8000-0000000005d1', '00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005a1',
   'open.md', '00000000-0000-4000-8000-0000000005c1/open.md', 'md', now() - interval '1 hour'),
  ('00000000-0000-4000-8000-0000000005d2', '00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005a1',
   'later.md', '00000000-0000-4000-8000-0000000005c1/later.md', 'md', now() + interval '1 day');

insert into public.material_chunks (id, group_id, material_id, chunk_index, content) values
  ('00000000-0000-4000-8000-0000000005e1', '00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005d1', 1, 'Glass is made from sand.'),
  ('00000000-0000-4000-8000-0000000005e2', '00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005d2', 1, 'Later lesson.');

-- f1, f2: student 1 on open / scheduled material; f3: student 2 on open material.
insert into public.student_annotations (id, group_id, student_id, material_id, chunk_index, anchor_kind, anchor, quote) values
  ('00000000-0000-4000-8000-0000000005f1', '00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005b1',
   '00000000-0000-4000-8000-0000000005d1', 1, 'text', '{"part":0,"start":0,"end":5}', 'Glass'),
  ('00000000-0000-4000-8000-0000000005f2', '00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005b1',
   '00000000-0000-4000-8000-0000000005d2', 1, 'text', '{"part":0,"start":0,"end":5}', 'Later'),
  ('00000000-0000-4000-8000-0000000005f3', '00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005b2',
   '00000000-0000-4000-8000-0000000005d1', 1, 'text', '{"part":0,"start":10,"end":14}', 'sand');

insert into public.knowledge_concepts (id, group_id, slug, label, kind) values
  ('00000000-0000-4000-8000-000000000501', '00000000-0000-4000-8000-0000000005c1', 'glass', 'glass', 'vocab');

-- Edges to: open chunk, scheduled chunk, student 1's annotation, student 2's annotation.
insert into public.concept_links (group_id, concept_id, target_kind, target_id, source) values
  ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-000000000501', 'chunk', '00000000-0000-4000-8000-0000000005e1', 'practice_set'),
  ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-000000000501', 'chunk', '00000000-0000-4000-8000-0000000005e2', 'practice_set'),
  ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-000000000501', 'annotation', '00000000-0000-4000-8000-0000000005f1', 'student'),
  ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-000000000501', 'annotation', '00000000-0000-4000-8000-0000000005f3', 'student');

-- A link cannot point to a concept of another class.
do $$
begin
  begin
    insert into public.concept_links (group_id, concept_id, target_kind, target_id) values
      ('00000000-0000-4000-8000-0000000005c2', '00000000-0000-4000-8000-000000000501', 'hint', '00000000-0000-4000-8000-0000000005ff');
    raise exception 'FAIL cross-class concept link accepted';
  exception when foreign_key_violation then
    raise notice 'ok   concept link must stay in the concept''s class';
  end;
end $$;

-- Student 1: own annotation on released material only, edges only to visible targets, no direct writes.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000005b1","role":"authenticated"}';
do $$
declare n int;
begin
  select count(*) into n from public.student_annotations;
  if n <> 1 then raise exception 'FAIL student 1 sees % annotations, expected 1', n; end if;
  if not exists (select 1 from public.student_annotations where id = '00000000-0000-4000-8000-0000000005f1') then
    raise exception 'FAIL student 1 does not see own annotation';
  end if;
  raise notice 'ok   student sees only own annotation on released material';

  if (select count(*) from public.knowledge_concepts) <> 1 then raise exception 'FAIL student 1 cannot see class concept'; end if;
  raise notice 'ok   student sees class concepts';

  select count(*) into n from public.concept_links;
  if n <> 2 then raise exception 'FAIL student 1 sees % links, expected 2 (open chunk + own annotation)', n; end if;
  raise notice 'ok   student sees only links to visible chunk and own annotation';

  begin
    insert into public.student_annotations (group_id, student_id, material_id, anchor_kind, anchor, quote) values
      ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005b1',
       '00000000-0000-4000-8000-0000000005d1', 'text', '{}', 'x');
    raise exception 'FAIL student could insert annotation directly';
  exception when insufficient_privilege then
    raise notice 'ok   student cannot insert annotations directly';
  end;

  begin
    update public.student_annotations set note = 'x' where id = '00000000-0000-4000-8000-0000000005f1';
    raise exception 'FAIL student could update annotation directly';
  exception when insufficient_privilege then
    raise notice 'ok   student cannot update annotations directly';
  end;

  begin
    insert into public.concept_links (group_id, concept_id, target_kind, target_id) values
      ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-000000000501', 'chunk', '00000000-0000-4000-8000-0000000005e2');
    raise exception 'FAIL student could insert concept link';
  exception when insufficient_privilege then
    raise notice 'ok   student cannot insert concept links';
  end;
end $$;

-- Outsider student: nothing.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000005b3","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.student_annotations) <> 0 then raise exception 'FAIL outsider sees annotations'; end if;
  if (select count(*) from public.knowledge_concepts) <> 0 then raise exception 'FAIL outsider sees concepts'; end if;
  if (select count(*) from public.concept_links) <> 0 then raise exception 'FAIL outsider sees links'; end if;
  if (select count(*) from public.student_class_overview()) <> 0 then raise exception 'FAIL outsider gets an overview row'; end if;
  raise notice 'ok   outsider student sees no annotations, concepts, links or overview';
end $$;

-- Teacher A: concepts and non-annotation links of own class, never students' annotations.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000005a1","role":"authenticated"}';
do $$
declare n int;
begin
  if (select count(*) from public.student_annotations) <> 0 then raise exception 'FAIL teacher reads student annotations'; end if;
  raise notice 'ok   teacher cannot read individual annotations';
  select count(*) into n from public.concept_links;
  if n <> 2 then raise exception 'FAIL teacher A sees % links, expected 2 chunk links', n; end if;
  if exists (select 1 from public.concept_links where target_kind = 'annotation') then
    raise exception 'FAIL teacher sees annotation links';
  end if;
  raise notice 'ok   teacher sees chunk links but no annotation links';
  if (select count(*) from public.student_class_overview()) <> 0 then raise exception 'FAIL teacher gets an overview row'; end if;
  raise notice 'ok   teacher gets no student overview rows';
end $$;

-- Teacher B (other class): nothing.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000005a2","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.knowledge_concepts) <> 0 or (select count(*) from public.concept_links) <> 0 then
    raise exception 'FAIL teacher B sees Class A concepts or links';
  end if;
  raise notice 'ok   teacher B sees nothing of Class A';
end $$;
reset role;

-- Overview data for student 1: a test due in 24 h (due soon, new), a past-due unsubmitted test (missing),
-- an aim ending today (due soon), one answered escalation.
insert into public.tests (id, group_id, creator_id, title, is_published, due_date) values
  ('00000000-0000-4000-8000-000000000511', '00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005a1', 'Quiz soon', true, now() + interval '24 hours'),
  ('00000000-0000-4000-8000-000000000512', '00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005a1', 'Quiz late', true, now() - interval '1 day'),
  ('00000000-0000-4000-8000-000000000513', '00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005a1', 'Draft', false, now() + interval '1 hour');
insert into public.aims (group_id, title, cadence, start_date, end_date, target_tests) values
  ('00000000-0000-4000-8000-0000000005c1', 'Daily aim', 'daily', (now() at time zone 'Asia/Ho_Chi_Minh')::date - 3,
   (now() at time zone 'Asia/Ho_Chi_Minh')::date + 10, 2);
insert into public.escalations (group_id, student_id, question, teacher_reply, status, answered_at) values
  ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005b1', 'Why?', 'Because.', 'answered', now() - interval '1 hour');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000005b1","role":"authenticated"}';
do $$
declare r record;
begin
  select * into strict r from public.student_class_overview();
  if r.group_id <> '00000000-0000-4000-8000-0000000005c1' or r.name <> 'Class A' then raise exception 'FAIL wrong class %', r.name; end if;
  if r.teacher_name is distinct from 'Cô An' then raise exception 'FAIL teacher_name %', r.teacher_name; end if;
  if r.due_soon_count <> 2 then raise exception 'FAIL due_soon_count % (expected test + aim = 2)', r.due_soon_count; end if;
  if r.missing_count <> 1 then raise exception 'FAIL missing_count %', r.missing_count; end if;
  if r.new_tests_count <> 1 then raise exception 'FAIL new_tests_count % (draft and past-due excluded)', r.new_tests_count; end if;
  if r.new_materials_count <> 1 then raise exception 'FAIL new_materials_count % (scheduled excluded)', r.new_materials_count; end if;
  if r.unread_escalations_count <> 1 then raise exception 'FAIL unread_escalations_count %', r.unread_escalations_count; end if;
  if r.next_deadline_at is null or r.next_deadline_kind not in ('test', 'aim') then raise exception 'FAIL next deadline missing'; end if;
  raise notice 'ok   student_class_overview counts (due soon, missing, new tests/materials, answered escalations)';
end $$;
reset role;

-- Submitting the soon test removes it from the counts.
insert into public.test_attempts (test_id, student_id, answers, auto_score, status) values
  ('00000000-0000-4000-8000-000000000511', '00000000-0000-4000-8000-0000000005b1', '{}', 0, 'submitted');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000005b1","role":"authenticated"}';
do $$
declare r record;
begin
  select * into strict r from public.student_class_overview();
  if r.due_soon_count <> 1 or r.new_tests_count <> 0 then
    raise exception 'FAIL submitted test still counted (due_soon %, new %)', r.due_soon_count, r.new_tests_count;
  end if;
  if r.next_deadline_kind <> 'aim' or r.next_deadline_at > now() + interval '48 hours' then
    raise exception 'FAIL next deadline should be current aim period within 48 h, got % at %', r.next_deadline_kind, r.next_deadline_at;
  end if;
  raise notice 'ok   submitted test leaves the overview counts and daily aim uses current period deadline';
end $$;
reset role;

-- During an active exam session, student 1 sees no annotations, concepts or links.
insert into public.exam_sessions (test_id, student_id, status, client_kind, order_seed, started_at, deadline) values
  ('00000000-0000-4000-8000-000000000512', '00000000-0000-4000-8000-0000000005b1', 'active', 'web', 1, now(), now() + interval '1 hour');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000005b1","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.student_annotations) <> 0 then raise exception 'FAIL annotations visible during exam'; end if;
  if (select count(*) from public.knowledge_concepts) <> 0 then raise exception 'FAIL concepts visible during exam'; end if;
  if (select count(*) from public.concept_links) <> 0 then raise exception 'FAIL links visible during exam'; end if;
  raise notice 'ok   active exam hides annotations, concepts and links';
end $$;
reset role;

-- Cap: the 101st annotation of one student on one material is refused (student 1 already has 1 on d1).
set local role service_role;
do $$
begin
  begin
    insert into public.student_annotations (group_id, student_id, material_id, anchor_kind, anchor, quote)
    select '00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005b1',
           '00000000-0000-4000-8000-0000000005d1', 'text', '{}', 'batch' || i
    from generate_series(1, 100) i;
    raise exception 'FAIL multi-row batch INSERT crossing 100 accepted';
  exception when check_violation then
    raise notice 'ok   multi-row batch INSERT crossing 100 annotations refused';
  end;

  insert into public.student_annotations (group_id, student_id, material_id, anchor_kind, anchor, quote)
  select '00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005b1',
         '00000000-0000-4000-8000-0000000005d1', 'text', '{}', 'q' || i
  from generate_series(1, 99) i;
  begin
    insert into public.student_annotations (group_id, student_id, material_id, anchor_kind, anchor, quote) values
      ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005b1',
       '00000000-0000-4000-8000-0000000005d1', 'text', '{}', 'one too many');
    raise exception 'FAIL 101st annotation accepted';
  exception when check_violation then
    raise notice 'ok   101st annotation per student and material refused';
  end;

  -- The same device key cannot be uploaded twice (localStorage migration is idempotent).
  insert into public.student_annotations (group_id, student_id, material_id, anchor_kind, anchor, quote, client_key) values
    ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005b2',
     '00000000-0000-4000-8000-0000000005d1', 'text', '{}', 'k', 'local-1');
  begin
    insert into public.student_annotations (group_id, student_id, material_id, anchor_kind, anchor, quote, client_key) values
      ('00000000-0000-4000-8000-0000000005c1', '00000000-0000-4000-8000-0000000005b2',
       '00000000-0000-4000-8000-0000000005d1', 'text', '{}', 'k', 'local-1');
    raise exception 'FAIL duplicate client_key accepted';
  exception when unique_violation then
    raise notice 'ok   duplicate client_key refused';
  end;
end $$;
reset role;

-- Deleting a chunk keeps the annotation and clears its chunk_index.
delete from public.material_chunks where id = '00000000-0000-4000-8000-0000000005e1';
do $$
begin
  if (select chunk_index from public.student_annotations where id = '00000000-0000-4000-8000-0000000005f1') is not null then
    raise exception 'FAIL chunk_index not cleared after chunk delete';
  end if;
  raise notice 'ok   chunk delete keeps annotation with chunk_index null';
end $$;

rollback;
