-- Idempotent: safe to run more than once on an existing project.
-- Red-team round 3 (2026-12-27): limits on rows a teacher or student can write, and no reuse of a deleted class id.
begin;

revoke insert (id) on public.groups from authenticated;

create or replace function learning_private.create_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    nullif(btrim(left(new.raw_user_meta_data ->> 'full_name', 100)), ''), -- the browser signs up directly, no route checks it
    case when new.raw_user_meta_data ->> 'role' = 'teacher' then 'teacher' else 'student' end
  );
  return new;
end;
$$;

create or replace function learning_private.limit_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
declare used integer;
begin
  -- One at a time per parent, or parallel requests would all see the old count.
  perform pg_advisory_xact_lock(hashtextextended('rows:' || tg_table_name || ':' || (to_jsonb(new) ->> tg_argv[0]), 0));
  execute format('select count(*) from %I.%I t where t.%I = $1 and ($2 is null or t.created_at > now() - $2)',
    tg_table_schema, tg_table_name, tg_argv[0])
  into used using (to_jsonb(new) ->> tg_argv[0])::uuid, tg_argv[2]::interval;
  if used >= tg_argv[1]::integer then
    if tg_argv[2] is not null then
      raise exception 'Bạn đã tạo % mục trong 24 giờ qua. Hãy thử lại sau.', tg_argv[1];
    end if;
    raise exception 'Đã đạt giới hạn % mục. Hãy liên hệ quản trị viên nếu cần thêm.', tg_argv[1];
  end if;
  return new;
end;
$$;

drop trigger if exists limit_rows on public.groups;
create trigger limit_rows before insert on public.groups
for each row execute function learning_private.limit_rows('teacher_id', '100');
drop trigger if exists limit_rows on public.aims;
create trigger limit_rows before insert on public.aims
for each row execute function learning_private.limit_rows('group_id', '300');
drop trigger if exists limit_rows on public.lesson_hints;
create trigger limit_rows before insert on public.lesson_hints
for each row execute function learning_private.limit_rows('group_id', '500');
drop trigger if exists limit_rows on public.tests;
create trigger limit_rows before insert on public.tests
for each row execute function learning_private.limit_rows('creator_id', '40', '1 day');

create or replace function public.create_test_with_questions(
  p_group_id uuid, p_title text, p_description text, p_due_date timestamptz,
  p_time_limit_mins integer, p_is_published boolean, p_questions jsonb,
  p_sections jsonb default '[]', p_settings jsonb default '{}'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  test_id_created uuid;
  item record;
  kind text;
  choices jsonb;
  answer_key text;
  section_ids uuid[] := '{}';
  section_no integer;
  new_section uuid;
begin
  if not learning_private.is_group_teacher(p_group_id) then
    raise insufficient_privilege;
  end if;
  if jsonb_typeof(p_questions) is distinct from 'array' then
    raise exception 'Đề kiểm tra cần danh sách câu hỏi.';
  end if;
  if jsonb_array_length(p_questions) not between 1 and 80 then
    raise exception 'Đề kiểm tra cần từ 1 đến 80 câu hỏi.';
  end if;
  -- Fields have their own limits; together they would still allow several MB a test.
  if char_length(p_questions::text) + char_length(coalesce(p_sections, '[]')::text) > 500000 then
    raise exception 'Đề kiểm tra quá dài. Hãy rút gọn đoạn đọc hoặc tách thành nhiều đề.';
  end if;
  if jsonb_typeof(coalesce(p_sections, '[]')) <> 'array' or jsonb_array_length(coalesce(p_sections, '[]')) > 20
    or jsonb_typeof(coalesce(p_settings, '{}')) <> 'object' then
    raise exception 'Phần thi hoặc cài đặt đề không hợp lệ.';
  end if;

  -- M7-03: shuffle, lockdown and violation settings; table checks reject values outside their sets.
  insert into public.tests (group_id, creator_id, title, description, due_date, time_limit_mins, is_published,
    shuffle_questions, shuffle_options, lockdown, violation_policy, max_violations)
  values (p_group_id, auth.uid(), btrim(p_title), p_description, p_due_date, p_time_limit_mins, p_is_published,
    coalesce((p_settings ->> 'shuffle_questions')::boolean, false), coalesce((p_settings ->> 'shuffle_options')::boolean, false),
    coalesce(p_settings ->> 'lockdown', 'off'), coalesce(p_settings ->> 'violation_policy', 'warn'),
    coalesce((p_settings ->> 'max_violations')::integer, 3))
  returning id into test_id_created;

  -- Sections in order; a listening section's audio must sit in this group's folder of the exam-audio bucket.
  for item in select * from jsonb_array_elements(coalesce(p_sections, '[]')) with ordinality as s(value, position)
  loop
    if jsonb_typeof(item.value -> 'title') is distinct from 'string'
      or (item.value ->> 'audio_path' is not null
        and item.value ->> 'audio_path' !~ ('^' || p_group_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp3|wav)$')) then
      raise exception 'Phần thi không hợp lệ.';
    end if;
    insert into public.test_sections (test_id, order_index, title, time_limit_mins, passage, audio_path, max_plays)
    values (test_id_created, item.position::integer, learning_private.trim_outer(item.value ->> 'title'),
      (item.value ->> 'time_limit_mins')::integer, nullif(item.value ->> 'passage', ''), item.value ->> 'audio_path',
      case when item.value ->> 'audio_path' is not null then coalesce((item.value ->> 'max_plays')::integer, 2) end)
    returning id into new_section;
    section_ids := section_ids || new_section;
  end loop;

  for item in select * from jsonb_array_elements(p_questions) with ordinality as q(value, position)
  loop
    kind := item.value ->> 'question_type';
    choices := coalesce(item.value -> 'options', '[]'::jsonb);
    answer_key := case when kind not in ('essay', 'speaking') then learning_private.trim_outer(item.value ->> 'correct_answer') end;
    section_no := (item.value ->> 'section')::integer;
    if jsonb_typeof(item.value -> 'prompt') is distinct from 'string'
      or jsonb_typeof(item.value -> 'points') is distinct from 'number'
      or jsonb_typeof(choices) <> 'array'
      or (kind not in ('essay', 'speaking') and jsonb_typeof(item.value -> 'correct_answer') is distinct from 'string')
      or (item.value ? 'rubric' and jsonb_typeof(item.value -> 'rubric') is distinct from 'string')
      or (section_no is not null and section_no not between 1 and coalesce(cardinality(section_ids), 0)) then
      raise exception 'Thông tin câu hỏi không hợp lệ.';
    end if;
    if jsonb_array_length(choices) > 12 or exists (
      select 1 from jsonb_array_elements(choices) c(value)
      where jsonb_typeof(c.value) <> 'string'
        or char_length(learning_private.trim_outer(c.value #>> '{}')) not between 1 and 1000
    ) then
      raise exception 'Lựa chọn trắc nghiệm không hợp lệ.';
    end if;
    -- mcq, and reading/listening that offer options, are graded by option text (M7-02): the key must be one option.
    if (kind = 'mcq' or (kind in ('reading', 'listening') and jsonb_array_length(choices) > 0)) and (
      jsonb_array_length(choices) < 2 or not (choices ? answer_key)
      or jsonb_array_length(choices) <> (select count(distinct c.value) from jsonb_array_elements(choices) c(value))
    ) then
      raise exception 'Câu trắc nghiệm cần các lựa chọn khác nhau và đáp án khớp một lựa chọn.';
    end if;
    -- Nested so the jsonb cast only ever runs on a gap_fill key (SQL does not promise short-circuit evaluation).
    if kind = 'gap_fill' then
      if jsonb_typeof(answer_key::jsonb) <> 'array' or jsonb_array_length(answer_key::jsonb) = 0 then
        raise exception 'Câu điền chỗ trống cần đáp án cho từng ô.';
      end if;
    end if;

    insert into public.test_questions (test_id, order_index, question_type, prompt, options, correct_answer, rubric, points, section_id)
    values (
      test_id_created, item.position::integer, kind, learning_private.trim_outer(item.value ->> 'prompt'),
      choices, answer_key, nullif(learning_private.trim_outer(item.value ->> 'rubric'), ''), (item.value ->> 'points')::numeric,
      section_ids[section_no]
    );
  end loop;
  return test_id_created;
end;
$$;

create or replace function public.save_self_learn_attempt(
  p_student_id uuid, p_exercise_set_id uuid, p_score numeric, p_correct_count integer, p_total_count integer, p_responses jsonb,
  p_attempt_id uuid default null -- chosen by the page, so a resend after a lost connection is not a second attempt
)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_attempt_id uuid;
  saved integer;
begin
  insert into public.exercise_attempts (id, exercise_set_id, student_id, score, correct_count, total_count)
  values (coalesce(p_attempt_id, gen_random_uuid()), p_exercise_set_id, p_student_id, p_score, p_correct_count, p_total_count)
  on conflict (id) do nothing
  returning id into v_attempt_id;
  if v_attempt_id is null then
    -- Only the very same answers: other answers under an old id would be graded and shown without being recorded.
    if exists (select 1 from public.exercise_attempts a
      where a.id = p_attempt_id and a.student_id = p_student_id and a.exercise_set_id = p_exercise_set_id)
      and not exists (
        select 1 from jsonb_to_recordset(p_responses) as r(question_id uuid, submitted_answer jsonb)
        where not exists (select 1 from public.exercise_responses e
          where e.attempt_id = p_attempt_id and e.question_id = r.question_id and e.submitted_answer = r.submitted_answer)
      ) then
      return p_attempt_id;
    end if;
    raise exception 'attempt id already used' using errcode = '22023';
  end if;
  if (select count(*) from public.exercise_attempts a
      where a.student_id = p_student_id and a.submitted_at > now() - interval '1 day') > 60 then
    raise exception 'Bạn đã nộp 60 bài tự luyện trong 24 giờ qua. Hãy nghỉ một chút rồi làm tiếp.';
  end if;
  insert into public.exercise_responses (
    attempt_id, question_id, student_id, question_version, submitted_answer, grade_status, score_ratio, graded_snapshot
  )
  select v_attempt_id, r.question_id, p_student_id, r.question_version, r.submitted_answer, r.grade_status, r.score_ratio, r.graded_snapshot
  from jsonb_to_recordset(p_responses) as r(
    question_id uuid, question_version integer, submitted_answer jsonb, grade_status text, score_ratio numeric, graded_snapshot jsonb
  );
  get diagnostics saved = row_count;
  if saved = 0 or saved is distinct from p_total_count then
    raise exception 'responses do not match total_count' using errcode = '22023';
  end if;
  return v_attempt_id;
end;
$$;

commit;
