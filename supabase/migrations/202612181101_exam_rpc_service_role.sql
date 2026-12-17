-- SEC-01 (audit HIGH-1): the exam RPCs identified the student by auth.uid() while the SEB and consent checks ran only
-- in the routes, so a student could call them with the anon key and take a proctored exam outside SEB or without
-- consent. Each now takes a last p_student_id: the service role (the routes, after their checks) must pass it; any other
-- caller is auth.uid() and is refused on a test with lockdown <> 'off'. lockdown='off' tests work as before. Idempotent.
begin;

drop function if exists learning_private.is_active_student(uuid, uuid);
create function learning_private.is_active_student(p_group_id uuid, p_student_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m join public.profiles p on p.id = m.student_id
    where m.group_id = p_group_id and m.status = 'active' and p.id = p_student_id and p.role = 'student'
  );
$$;

drop function if exists learning_private.exam_student(uuid, uuid);
create function learning_private.exam_student(p_test_id uuid, p_student_id uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.role() = 'service_role' then
    if p_student_id is null then
      raise insufficient_privilege using message = 'p_student_id is required for a server call.';
    end if;
    return p_student_id;
  end if;
  if exists (select 1 from public.tests t where t.id = p_test_id and t.lockdown <> 'off') then
    raise insufficient_privilege using message = 'Bài thi có giám sát chỉ làm được ở trang làm bài.';
  end if;
  return auth.uid();
end;
$$;

drop function if exists public.start_exam(uuid, text);
drop function if exists public.start_exam(uuid, text, uuid);
create function public.start_exam(p_test_id uuid, p_client_kind text, p_student_id uuid default null) returns public.exam_sessions
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := learning_private.exam_student(p_test_id, p_student_id);
  exam public.tests%rowtype;
  exam_session public.exam_sessions%rowtype;
  started timestamptz;
begin
  select * into exam from public.tests t where t.id = p_test_id;
  if not found or not exam.is_published or not learning_private.is_active_student(exam.group_id, caller_id) then
    raise insufficient_privilege;
  end if;
  if exists (select 1 from public.test_attempts a where a.test_id = p_test_id and a.student_id = caller_id) then
    raise unique_violation using message = 'Bài kiểm tra đã được nộp.';
  end if;

  -- M8-04 audit: one timer per student and test, so a test begun with the retired begin_test does not start again.
  if exists (select 1 from learning_private.test_starts s where s.test_id = p_test_id and s.student_id = caller_id) then
    raise exception 'Bài kiểm tra này đã được bắt đầu theo cách cũ. Hãy liên hệ giáo viên.';
  end if;

  select * into exam_session from public.exam_sessions s where s.test_id = p_test_id and s.student_id = caller_id;
  if not found then
    started := clock_timestamp();
    if started >= exam.due_date then
      raise exception 'Bài kiểm tra đã hết hạn.';
    end if;
    insert into public.exam_sessions (test_id, student_id, client_kind, order_seed, started_at, deadline)
    values (
      p_test_id, caller_id, p_client_kind, floor(random() * 9007199254740991)::bigint, started,
      -- Rule 12: without time limit or due date the session ends with its 3-hour AI lock (active_test_lock).
      coalesce(least(exam.due_date, started + make_interval(mins => exam.time_limit_mins)), started + interval '3 hours')
    )
    on conflict (test_id, student_id) do nothing;
    select * into exam_session from public.exam_sessions s where s.test_id = p_test_id and s.student_id = caller_id;
  end if;

  if exam_session.status = 'submitted' then
    raise unique_violation using message = 'Bài kiểm tra đã được nộp.';
  end if;
  if exam_session.status = 'locked' then
    raise exception 'Bài thi đã bị khóa do vi phạm quy chế. Hãy liên hệ giáo viên.';
  end if;
  if exam_session.status = 'expired' or clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;
  return exam_session;
end;
$$;

drop function if exists public.exam_questions(uuid);
drop function if exists public.exam_questions(uuid, uuid);
create function public.exam_questions(p_session_id uuid, p_student_id uuid default null)
returns table (
  id uuid, section_id uuid, display_order integer, question_type text, prompt text, options jsonb, points numeric,
  section_title text, section_time_limit_mins integer, passage text, max_plays integer
)
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := learning_private.exam_student(
    (select s.test_id from public.exam_sessions s where s.id = p_session_id), p_student_id);
  exam_session public.exam_sessions%rowtype;
  exam public.tests%rowtype;
begin
  select * into exam_session from public.exam_sessions s where s.id = p_session_id and s.student_id = caller_id;
  if not found then
    raise insufficient_privilege;
  end if;
  select * into exam from public.tests t where t.id = exam_session.test_id;
  if not exam.is_published or not learning_private.is_active_student(exam.group_id, caller_id) then
    raise insufficient_privilege;
  end if;
  if exam_session.status <> 'active' then
    raise exception 'Phiên thi không còn mở.';
  end if;
  if clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;

  return query
  select q.id, q.section_id, (row_number() over w)::integer, q.question_type, q.prompt,
    case when exam.shuffle_options then (
      select coalesce(jsonb_agg(o.value order by
        md5(exam_session.order_seed::text || ':' || q.id::text || ':' || (o.value #>> '{}')) collate "C"), '[]'::jsonb)
      from jsonb_array_elements(q.options) o(value)
    ) else q.options end,
    q.points, s.title, s.time_limit_mins, s.passage, s.max_plays
  from public.test_questions q
  left join public.test_sections s on s.id = q.section_id
  where q.test_id = exam_session.test_id
  window w as (order by s.order_index nulls first,
    (case when exam.shuffle_questions then md5(exam_session.order_seed::text || ':' || q.id::text) end) collate "C",
    q.order_index)
  order by 3;
end;
$$;

drop function if exists public.save_exam_answers(uuid, jsonb);
drop function if exists public.save_exam_answers(uuid, jsonb, uuid);
create function public.save_exam_answers(p_session_id uuid, p_answers jsonb, p_student_id uuid default null) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := learning_private.exam_student(
    (select s.test_id from public.exam_sessions s where s.id = p_session_id), p_student_id);
  exam_session public.exam_sessions%rowtype;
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
  update public.exam_sessions s set draft_answers = learning_private.checked_answers(exam_session.test_id, p_answers)
  where s.id = p_session_id;
  return clock_timestamp();
end;
$$;

drop function if exists public.use_exam_audio_play(uuid, uuid);
drop function if exists public.use_exam_audio_play(uuid, uuid, uuid);
create function public.use_exam_audio_play(p_session_id uuid, p_section_id uuid, p_student_id uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := learning_private.exam_student(
    (select s.test_id from public.exam_sessions s where s.id = p_session_id), p_student_id);
  exam_session public.exam_sessions%rowtype;
  allowed integer;
  used integer;
begin
  select * into exam_session from public.exam_sessions s where s.id = p_session_id and s.student_id = caller_id;
  if not found or not exists (
    select 1 from public.tests t where t.id = exam_session.test_id and learning_private.is_active_student(t.group_id, caller_id)
  ) then
    raise insufficient_privilege;
  end if;
  select coalesce(s.max_plays, 1) into allowed from public.test_sections s
  where s.id = p_section_id and s.test_id = exam_session.test_id and s.audio_path is not null;
  if not found then
    raise insufficient_privilege;
  end if;
  if exam_session.status <> 'active' then
    raise exception 'Phiên thi không còn mở.';
  end if;
  if clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;
  -- One statement: two concurrent requests cannot both take the last play.
  insert into public.exam_audio_plays as p (session_id, section_id, plays_used) values (p_session_id, p_section_id, 1)
  on conflict (session_id, section_id) do update set plays_used = p.plays_used + 1 where p.plays_used < allowed
  returning p.plays_used into used;
  if used is null then
    raise sqlstate 'PT409' using message = 'Bạn đã dùng hết lượt nghe của phần này.';
  end if;
  return used;
end;
$$;

drop function if exists public.save_exam_recording(uuid, uuid, text, text);
drop function if exists public.save_exam_recording(uuid, uuid, text, text, uuid);
create function public.save_exam_recording(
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

drop function if exists public.submit_test(uuid, jsonb);
drop function if exists public.submit_test(uuid, jsonb, uuid);
create function public.submit_test(p_test_id uuid, p_answers jsonb, p_student_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := learning_private.exam_student(p_test_id, p_student_id);
begin
  if not exists (
    select 1 from public.tests t
    where t.id = p_test_id and t.is_published and learning_private.is_active_student(t.group_id, caller_id)
  ) then
    raise insufficient_privilege;
  end if;
  return learning_private.submit_attempt(p_test_id, caller_id, p_answers);
end;
$$;

revoke all on function learning_private.is_active_student(uuid, uuid), learning_private.exam_student(uuid, uuid)
from public, anon, authenticated, service_role;
revoke all on function public.start_exam(uuid, text, uuid), public.exam_questions(uuid, uuid),
  public.save_exam_answers(uuid, jsonb, uuid), public.use_exam_audio_play(uuid, uuid, uuid),
  public.save_exam_recording(uuid, uuid, text, text, uuid), public.submit_test(uuid, jsonb, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.start_exam(uuid, text, uuid), public.exam_questions(uuid, uuid),
  public.save_exam_answers(uuid, jsonb, uuid), public.use_exam_audio_play(uuid, uuid, uuid),
  public.save_exam_recording(uuid, uuid, text, text, uuid), public.submit_test(uuid, jsonb, uuid)
to authenticated, service_role;

commit;
