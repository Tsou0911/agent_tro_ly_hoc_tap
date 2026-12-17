-- Security audit fixes (35d2506..e078398): material lock during exams (rule 12), consent withdrawal deletes style samples
-- in SQL (rule 13), STT upload cap per exam session, exam audio paths limited to <group>/<uuid>.(mp3|wav). Idempotent.
begin;

alter table public.exam_sessions add column if not exists recording_uploads integer not null default 0;
alter table public.exam_sessions drop constraint if exists exam_sessions_recording_uploads_check;
alter table public.exam_sessions add constraint exam_sessions_recording_uploads_check check (recording_uploads >= 0);

-- Policies depend on material_visible, so it is replaced in place (same signature), not dropped.
create or replace function public.material_visible(p_material uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.materials m
    where m.id = p_material and (
      learning_private.is_group_teacher(m.group_id)
      or (learning_private.is_group_student(m.group_id)
        and not public.active_test_lock() -- rule 12: no course material while an exam is open
        and (m.release_at is null or m.release_at <= now())
        and (m.prerequisite_id is null or exists (
          select 1 from public.material_completions c
          where c.material_id = m.prerequisite_id and c.student_id = (select auth.uid())
        )))
    )
  );
$$;

drop function if exists public.record_consent(text, boolean, text);
create function public.record_consent(p_kind text, p_granted boolean, p_version text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student') then
    raise insufficient_privilege;
  end if;
  insert into public.consents (student_id, kind, granted, policy_version)
  values ((select auth.uid()), p_kind, p_granted, p_version);
  -- Withdrawing the writing consent deletes the style samples kept under it (M8-06), however it is called.
  if p_kind = 'writing_baseline' and not p_granted then
    delete from public.writing_baselines w where w.student_id = (select auth.uid()); -- destructive: ok (runtime only: the student withdrew consent, rule 13; running this migration deletes nothing)
  end if;
end;
$$;
revoke all on function public.record_consent(text, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.record_consent(text, boolean, text) to authenticated;

drop function if exists public.save_exam_recording(uuid, uuid, text, text);
create function public.save_exam_recording(p_session_id uuid, p_question_id uuid, p_ext text, p_transcript text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  exam_session public.exam_sessions%rowtype;
  exam_group uuid;
  recording_path text;
begin
  select * into exam_session from public.exam_sessions s
  where s.id = p_session_id and s.student_id = (select auth.uid()) for update;
  if found then
    select t.group_id into exam_group from public.tests t
    where t.id = exam_session.test_id and learning_private.is_group_student(t.group_id);
  end if;
  if exam_group is null or p_ext is null or p_ext not in ('webm', 'ogg', 'm4a', 'mp3') or not exists (
    select 1 from public.test_questions q
    where q.id = p_question_id and q.test_id = exam_session.test_id and q.question_type = 'speaking'
  ) then
    raise insufficient_privilege;
  end if;
  if exam_session.status <> 'active' then
    raise exception 'Phiên thi không còn mở.';
  end if;
  if clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;
  -- Each upload costs one platform STT call: at most 3 recordings per speaking question per session.
  if p_transcript is null and exam_session.recording_uploads >= 3 * (
    select count(*) from public.test_questions q where q.test_id = exam_session.test_id and q.question_type = 'speaking'
  ) then
    raise sqlstate 'PT429' using message = 'Bạn đã ghi âm quá số lần cho phép trong bài này.';
  end if;
  recording_path := exam_group::text || '/' || p_session_id::text || '/' || p_question_id::text || '.' || p_ext;
  update public.exam_sessions s set
    recording_uploads = s.recording_uploads + case when p_transcript is null then 1 else 0 end,
    recordings = s.recordings || jsonb_build_object(p_question_id::text, recording_path),
    draft_answers = case when p_transcript is null then s.draft_answers else s.draft_answers
      || learning_private.checked_answers(exam_session.test_id, jsonb_build_object(p_question_id::text, p_transcript)) end
  where s.id = p_session_id;
  return recording_path;
end;
$$;
revoke all on function public.save_exam_recording(uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.save_exam_recording(uuid, uuid, text, text) to authenticated;

drop function if exists public.create_test_with_questions(uuid, text, text, timestamptz, integer, boolean, jsonb, jsonb, jsonb);
create function public.create_test_with_questions(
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
revoke all on function public.create_test_with_questions(uuid, text, text, timestamptz, integer, boolean, jsonb, jsonb, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.create_test_with_questions(uuid, text, text, timestamptz, integer, boolean, jsonb, jsonb, jsonb)
  to authenticated;

commit;
