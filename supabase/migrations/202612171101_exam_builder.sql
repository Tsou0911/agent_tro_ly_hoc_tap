-- M7-03: exam builder. create_test_with_questions also takes sections (time limit, passage, audio + plays) and
-- test settings (shuffle, lockdown, violations); private exam-audio bucket for listening sections. Idempotent.
begin;

-- The argument list changes, so the old 7-argument version must go (an overload would make old calls ambiguous).
drop function if exists public.create_test_with_questions(uuid, text, text, timestamptz, integer, boolean, jsonb);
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
        and (split_part(item.value ->> 'audio_path', '/', 1) <> p_group_id::text or split_part(item.value ->> 'audio_path', '/', 2) = '')) then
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

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exam-audio', 'exam-audio', false, 4 * 1024 * 1024, array['audio/mpeg', 'audio/wav', 'audio/x-wav'])
on conflict (id) do nothing;
drop policy if exists exam_audio_teacher_read on storage.objects;
create policy exam_audio_teacher_read on storage.objects for select to authenticated
using (bucket_id = 'exam-audio' and learning_private.is_group_teacher(learning_private.material_path_group(name)));
drop policy if exists exam_audio_teacher_upload on storage.objects;
create policy exam_audio_teacher_upload on storage.objects for insert to authenticated
with check (bucket_id = 'exam-audio' and learning_private.is_group_teacher(learning_private.material_path_group(name)));
drop policy if exists exam_audio_teacher_remove on storage.objects;
create policy exam_audio_teacher_remove on storage.objects for delete to authenticated
using (bucket_id = 'exam-audio' and learning_private.is_group_teacher(learning_private.material_path_group(name)));

commit;
