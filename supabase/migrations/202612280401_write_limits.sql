-- Idempotent: safe to run more than once on an existing project.
-- One account can no longer fill the 500 MB database through exam autosaves, material text, weekly reflections or consent
-- refusals. Deploy the app first: it deletes material files as the server, which this migration makes the only way.
begin;

alter table public.exam_sessions add column if not exists draft_saves integer not null default 0;
alter table public.exam_sessions drop constraint if exists exam_sessions_draft_saves_check;
alter table public.exam_sessions add constraint exam_sessions_draft_saves_check check (draft_saves >= 0);

create or replace function public.save_exam_answers(p_session_id uuid, p_answers jsonb, p_student_id uuid default null,
  p_page uuid default null, p_seq integer default null) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := learning_private.exam_student(
    (select s.test_id from public.exam_sessions s where s.id = p_session_id), p_student_id);
  exam_session public.exam_sessions%rowtype;
  checked jsonb;
begin
  select * into exam_session from public.exam_sessions s
  where s.id = p_session_id and s.student_id = caller_id for update;
  if not found or not exists (
    select 1 from public.tests t where t.id = exam_session.test_id and learning_private.is_active_student(t.group_id, caller_id)
  ) then
    raise insufficient_privilege;
  end if;
  if exam_session.status <> 'active' then
    raise exception 'Phiên thi không còn mở.';
  end if;
  if clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;
  checked := learning_private.checked_answers(exam_session.test_id, p_answers);
  -- Students can call this directly, and every save rewrites the whole draft: the page saves about 6 times a minute.
  if exam_session.draft_saves >= 60 + 15 * ceil(extract(epoch from clock_timestamp() - exam_session.started_at) / 60) then
    raise exception 'Bạn lưu bài quá nhanh. Hãy đợi một phút rồi thử lại.';
  end if;
  if octet_length((exam_session.draft_answers || checked)::text) > 300000 then
    raise exception 'Bài làm quá dài. Hãy rút gọn câu trả lời.';
  end if;
  -- A save that a later one from the same page overtook only fills in answers still missing.
  if p_page = exam_session.draft_page and p_seq <= exam_session.draft_seq then
    update public.exam_sessions s set draft_answers = checked || s.draft_answers, draft_saves = s.draft_saves + 1 where s.id = p_session_id;
  else
    update public.exam_sessions s set draft_answers = s.draft_answers || checked, draft_page = p_page, draft_seq = p_seq, draft_saves = s.draft_saves + 1
    where s.id = p_session_id;
  end if;
  return clock_timestamp();
end;
$$;

create or replace function public.record_consent(p_kind text, p_granted boolean, p_version text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student') then
    raise insufficient_privilege;
  end if;
  -- The same choice sent again adds no row, nor does refusing twice under different versions; only 50 changes a day are kept,
  -- and withdrawing always goes through.
  if (p_granted or coalesce((select c.granted from public.consents c
        where c.student_id = (select auth.uid()) and c.kind = p_kind order by c.created_at desc, c.id desc limit 1), true))
    and (select row(c.granted, c.policy_version) is distinct from row(p_granted, p_version) from (select 1) one
      left join lateral (select granted, policy_version from public.consents
        where student_id = (select auth.uid()) and kind = p_kind order by created_at desc, id desc limit 1) c on true) then
    if p_granted and (select count(*) from public.consents c
        where c.student_id = (select auth.uid()) and c.created_at > now() - interval '1 day') >= 50 then
      raise exception 'Bạn đã đổi lựa chọn đồng ý quá nhiều lần hôm nay. Hãy thử lại vào ngày mai.';
    end if;
    insert into public.consents (student_id, kind, granted, policy_version, created_at)
    values ((select auth.uid()), p_kind, p_granted, p_version, clock_timestamp()); -- the latest row decides, also within one transaction
  end if;
  -- Withdrawing a baseline consent deletes the samples kept under it (M8-06, M8-07), however it is called.
  if p_kind = 'writing_baseline' and not p_granted then
    delete from public.writing_baselines w where w.student_id = (select auth.uid()); -- destructive: ok (runtime only: the student withdrew consent, rule 13; running this migration deletes nothing)
  elsif p_kind = 'voice_baseline' and not p_granted then
    delete from public.voice_baselines v where v.student_id = (select auth.uid()); -- destructive: ok (runtime only: the student withdrew consent, rule 13; running this migration deletes nothing)
  end if;
end;
$$;

create or replace function public.save_material(
  p_group_id uuid, p_title text, p_file_url text, p_file_type text, p_chunks text[],
  p_chunk_meta jsonb default '[]', p_kind text default 'document', p_duration_seconds integer default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  material_id_saved uuid;
begin
  if not learning_private.is_group_teacher(p_group_id) then
    raise insufficient_privilege;
  end if;

  if p_file_url is null or split_part(p_file_url, '/', 1) <> p_group_id::text
    or split_part(p_file_url, '/', 2) = '' then
    raise exception 'Đường dẫn tài liệu không hợp lệ.';
  end if;
  -- Teachers can call this directly: only a file the server uploaded (inside the storage quota) becomes a material, once.
  if not exists (select 1 from storage.objects o where o.bucket_id = 'materials' and o.name = p_file_url)
    or exists (select 1 from public.materials m where m.file_url = p_file_url) then
    raise exception 'Đường dẫn tài liệu không hợp lệ.';
  end if;
  if (select sum(char_length(chunk.content)) from unnest(p_chunks) as chunk(content)) > 2000000 then
    raise exception 'Tài liệu quá dài.';
  end if;
  -- The storage quota counts file bytes; a small compressed file can still hold much text. One save at a time per teacher.
  perform pg_advisory_xact_lock(hashtextextended('material-text:' || auth.uid()::text, 0));
  -- A chunk counts as at least 500 characters: a row costs space however short its text is.
  if (select coalesce(sum(greatest(char_length(c.content), 500)), 0) from public.material_chunks c join public.groups g on g.id = c.group_id
      where g.teacher_id = auth.uid()) + (select coalesce(sum(greatest(char_length(chunk.content), 500)), 0) from unnest(p_chunks) as chunk(content)) > 10000000 then
    raise exception 'Tài liệu của bạn đã chứa quá nhiều chữ. Hãy xóa bớt tài liệu cũ.';
  end if;
  if coalesce(cardinality(p_chunks), 0) = 0 or array_ndims(p_chunks) <> 1
    or exists (select 1 from unnest(p_chunks) as chunk(content) where nullif(btrim(chunk.content), '') is null) then
    raise exception 'Tài liệu cần có nội dung.';
  end if;
  if jsonb_typeof(coalesce(p_chunk_meta, '[]')) <> 'array' then
    raise exception 'Vị trí đoạn không hợp lệ.';
  end if;

  insert into public.materials (group_id, uploader_id, title, file_url, file_type, kind, duration_seconds)
  values (p_group_id, auth.uid(), btrim(p_title), p_file_url, p_file_type, coalesce(p_kind, 'document'), p_duration_seconds)
  returning id into material_id_saved;

  -- M6-04: element i of p_chunk_meta ({page?, start_ms?, end_ms?}) describes chunk i; missing elements leave the place null.
  insert into public.material_chunks (material_id, group_id, chunk_index, content, page, start_ms, end_ms)
  select material_id_saved, p_group_id, chunk.position::integer, chunk.content,
    (place.meta ->> 'page')::integer, (place.meta ->> 'start_ms')::integer, (place.meta ->> 'end_ms')::integer
  from unnest(p_chunks) with ordinality as chunk(content, position)
  cross join lateral (select coalesce(p_chunk_meta, '[]') -> (chunk.position::integer - 1) as meta) as place;

  return material_id_saved;
end;
$$;

create or replace function public.save_exam_recording(
  p_session_id uuid, p_question_id uuid, p_ext text, p_transcript text default null, p_student_id uuid default null
)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := learning_private.exam_student(
    (select s.test_id from public.exam_sessions s where s.id = p_session_id), p_student_id);
  exam_session public.exam_sessions%rowtype;
  exam_group uuid;
  recording_path text;
begin
  select * into exam_session from public.exam_sessions s
  where s.id = p_session_id and s.student_id = caller_id for update;
  if found then
    select t.group_id into exam_group from public.tests t
    where t.id = exam_session.test_id and learning_private.is_active_student(t.group_id, caller_id);
  end if;
  -- Only the server sends a transcript, after a counted upload: called directly, this would be an autosave without limits.
  if (p_transcript is not null and coalesce(auth.role(), '') <> 'service_role') or exam_group is null or p_ext is null or p_ext not in ('webm', 'ogg', 'm4a', 'mp3') or not exists (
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

drop policy if exists learning_materials_remove on storage.objects;

drop trigger if exists limit_rows on public.weekly_reflections;
create trigger limit_rows before insert on public.weekly_reflections
for each row execute function learning_private.limit_rows('student_id', '20', '1 day');

drop trigger if exists limit_rows on public.practice_sessions;
create trigger limit_rows before insert on public.practice_sessions
for each row execute function learning_private.limit_rows('student_id', '100', '1 day'); -- reading practice uses no AI, so no other cap covers it

commit;
