-- M7-05: spoken answers. POST /api/exam/recording checks the session with save_exam_recording, uploads the recording to
-- the private exam-recordings bucket with the server client, and saves the transcript as the draft answer. The group
-- teacher plays it on the grading page through a signed URL. Students have no Storage policy at all. Idempotent.
begin;

-- Question id → object path in exam-recordings; written only by save_exam_recording.
alter table public.exam_sessions add column if not exists recordings jsonb not null default '{}';

-- Records where the recording of a speaking question of the caller's active session lives
-- (<group_id>/<session_id>/<question_id>.<ext>) and returns that path. With a transcript, it also becomes the question's
-- draft answer (merged, checked like save_exam_answers), so submit_test grades it with the other drafts.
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
  recording_path := exam_group::text || '/' || p_session_id::text || '/' || p_question_id::text || '.' || p_ext;
  update public.exam_sessions s set
    recordings = s.recordings || jsonb_build_object(p_question_id::text, recording_path),
    draft_answers = case when p_transcript is null then s.draft_answers else s.draft_answers
      || learning_private.checked_answers(exam_session.test_id, jsonb_build_object(p_question_id::text, p_transcript)) end
  where s.id = p_session_id;
  return recording_path;
end;
$$;

revoke all on function public.save_exam_recording(uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.save_exam_recording(uuid, uuid, text, text) to authenticated;

-- Only the server (service role, after save_exam_recording) writes here; the group teacher reads for grading.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('exam-recordings', 'exam-recordings', false, 10 * 1024 * 1024, array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg'])
on conflict (id) do nothing;
drop policy if exists exam_recordings_teacher_read on storage.objects;
create policy exam_recordings_teacher_read on storage.objects for select to authenticated
using (bucket_id = 'exam-recordings' and learning_private.is_group_teacher(learning_private.material_path_group(name)));

commit;
