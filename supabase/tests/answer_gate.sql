-- 202612270701: reveals_answer says only yes or no, to the server only; a removed student keeps their name on work they left.
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000071aa', 'ag-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000071ab', 'ag-a@example.test', '{"role":"student","full_name":"An"}'),
  ('00000000-0000-4000-8000-0000000071ac', 'ag-b@example.test', '{"role":"student","full_name":"Binh"}');
insert into public.groups (id, teacher_id, name) values ('00000000-0000-4000-8000-0000000071a1', '00000000-0000-4000-8000-0000000071aa', 'AG');
insert into public.memberships (group_id, student_id, status) values
  ('00000000-0000-4000-8000-0000000071a1', '00000000-0000-4000-8000-0000000071ab', 'removed'),
  ('00000000-0000-4000-8000-0000000071a1', '00000000-0000-4000-8000-0000000071ac', 'removed');
insert into public.tests (id, group_id, creator_id, title, due_date, is_published) values
  ('00000000-0000-4000-8000-0000000071b1', '00000000-0000-4000-8000-0000000071a1', '00000000-0000-4000-8000-0000000071aa', 'Q', now() - interval '1 day', true);
insert into public.test_questions (id, test_id, order_index, question_type, prompt, options, correct_answer, points) values
  ('00000000-0000-4000-8000-0000000071c1', '00000000-0000-4000-8000-0000000071b1', 1, 'short_answer', 'I ___ (go) home yesterday.', '[]', 'went', 1),
  ('00000000-0000-4000-8000-0000000071c2', '00000000-0000-4000-8000-0000000071b1', 2, 'gap_fill', 'I lived here ___ 2020 ___ two years.', '[]', '["since","for"]', 1),
  ('00000000-0000-4000-8000-0000000071c3', '00000000-0000-4000-8000-0000000071b1', 3, 'short_answer', 'We meet ___ May.', '[]', 'in', 1),
  ('00000000-0000-4000-8000-0000000071c4', '00000000-0000-4000-8000-0000000071b1', 4, 'short_answer', '她吃___饭。', '[]', '了', 1),
  ('00000000-0000-4000-8000-0000000071c5', '00000000-0000-4000-8000-0000000071b1', 5, 'short_answer', 'She ___ (not go).', '[]', 'doesn''t go | does not go', 1),
  ('00000000-0000-4000-8000-0000000071c6', '00000000-0000-4000-8000-0000000071b1', 6, 'short_answer', 'Does she ___ (work) here?', '[]', 'work', 1);
insert into public.test_attempts (id, test_id, student_id, answers, auto_score, status) values
  ('00000000-0000-4000-8000-0000000071d1', '00000000-0000-4000-8000-0000000071b1', '00000000-0000-4000-8000-0000000071ab',
   '{"00000000-0000-4000-8000-0000000071c1":"goed","00000000-0000-4000-8000-0000000071c2":"[\"since\",\"since\"]","00000000-0000-4000-8000-0000000071c3":"on","00000000-0000-4000-8000-0000000071c5":"don''t go","00000000-0000-4000-8000-0000000071c6":"works"}', 0, 'graded');

set local role service_role;
do $$
declare
  a uuid := '00000000-0000-4000-8000-0000000071ab';
  d uuid := '00000000-0000-4000-8000-0000000071d1';
  r record;
begin
  for r in select * from (values
    ('1', 'Dùng **went** nhé.', true), ('1', 'Đây là động từ bất quy tắc.', false),
    ('2', 'Ô sau là for.', true), ('2', 'since chỉ mốc bắt đầu.', false),
    ('3', 'Trước tháng dùng giới từ in.', true), ('3', 'Giới từ phù hợp là in.', true), ('3', 'Look in the book.', false),
    ('4', 'Thêm 了 sau động từ.', true), ('4', '了 là trợ từ.', false),
    ('5', 'Viết does + not go.', true), ('5', 'Viết doesn’t go.', true), ('6', 'Sau does, work giữ nguyên.', false)
  ) c(q, said, expected) loop
    if public.reveals_answer(a, d, ('00000000-0000-4000-8000-0000000071c' || r.q)::uuid, array[r.said]) is distinct from array[r.expected] then
      raise exception 'FAIL gate % on "%"', r.q, r.said;
    end if;
  end loop;
  if public.reveals_answer(a, d, null, array['x', 'I went.', 'y']) is distinct from array[false, true, false] then raise exception 'FAIL gate for a whole attempt'; end if;
  if public.reveals_answer('00000000-0000-4000-8000-0000000071ac', d, null, array['x', 'y']) is distinct from array[true, true] then raise exception 'FAIL gate for another student'; end if;
  raise notice 'ok   the gate spots typed answers and lets hints through';
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000071ab","role":"authenticated"}';
do $$
begin
  perform public.reveals_answer('00000000-0000-4000-8000-0000000071ab', '00000000-0000-4000-8000-0000000071d1', null, array['went']);
  raise exception 'FAIL a student can test guesses';
exception when insufficient_privilege then
  raise notice 'ok   a student cannot call the gate';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000071aa","role":"authenticated"}';
do $$
begin
  if (select string_agg(full_name, ',') from public.profiles where role = 'student') is distinct from 'An' then
    raise exception 'FAIL names of removed students';
  end if;
  raise notice 'ok   a removed student is named on their work, a rejected applicant is hidden';
end $$;
rollback;
