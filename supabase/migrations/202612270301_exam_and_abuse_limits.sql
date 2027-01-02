-- Idempotent: safe to run more than once on an existing project.
-- Fixes from the red-team round of 2026-12-27: exam answers and locks, limits on direct writes, passage search.
begin;

alter table public.exam_sessions add column if not exists unlocks timestamptz[] not null default '{}';
update public.exam_sessions set unlocks = array[unlocked_at] where unlocked_at is not null and unlocks = '{}';

create or replace function learning_private.fold_answer(p_value text) returns text
language sql immutable strict set search_path = '' as $$
  select lower(btrim(regexp_replace(
    -- Quotes before NFKC, which splits an acute accent into a space and a mark.
    normalize(translate(p_value, U&'\2019\2018\0060\00B4\02BC\2032', ''''''''''''''), NFKC),
    U&'[\0009-\000D\0020\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]+', ' ', 'g')));
$$;

create or replace function learning_private.accepts_answer(p_key text, p_answer text) returns boolean
language sql immutable set search_path = '' as $$
  select exists (
    select 1 from regexp_split_to_table(p_key, E'[|\n]') k(value)
    where learning_private.fold_answer(k.value) <> ''
      and learning_private.fold_answer(k.value) = learning_private.fold_answer(p_answer)
  );
$$;

create or replace function public.active_test_lock() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from learning_private.test_starts s
    join public.tests t on t.id = s.test_id
    where s.student_id = (select auth.uid()) and learning_private.is_active_student(t.group_id, s.student_id)
      and not exists (select 1 from public.test_attempts a where a.test_id = s.test_id and a.student_id = s.student_id)
      and now() < least(coalesce(s.deadline, s.started_at + interval '3 hours'), coalesce(t.due_date, 'infinity'::timestamptz))
  ) or exists (
    select 1 from public.exam_sessions e
    join public.tests t on t.id = e.test_id
    where e.student_id = (select auth.uid()) and learning_private.is_active_student(t.group_id, e.student_id) and (
      (e.status = 'active' and now() < coalesce(e.deadline, e.started_at + interval '3 hours'))
      or (e.status = 'locked' and now() < least(e.started_at + interval '24 hours', coalesce(t.due_date, 'infinity'::timestamptz)))
    )
  );
$$;

create or replace function public.save_exam_answers(p_session_id uuid, p_answers jsonb, p_student_id uuid default null) returns timestamptz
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
  update public.exam_sessions s set draft_answers = s.draft_answers || learning_private.checked_answers(exam_session.test_id, p_answers)
  where s.id = p_session_id;
  return clock_timestamp();
end;
$$;

create or replace function public.resume_exam(p_session_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  exam_session public.exam_sessions%rowtype;
  exam public.tests%rowtype;
  locked_since timestamptz;
  new_deadline timestamptz;
begin
  select * into exam_session from public.exam_sessions s where s.id = p_session_id for update;
  select * into exam from public.tests t where t.id = exam_session.test_id;
  if exam_session.id is null or not learning_private.is_group_teacher(exam.group_id) then
    raise insufficient_privilege;
  end if;
  if exam_session.status <> 'locked' then
    raise exception 'Phiên thi này không bị khóa.';
  end if;
  -- A locked session stores no more events, so its last event is the moment it was locked.
  select coalesce(max(e.server_at), clock_timestamp()) into locked_since
  from public.exam_events e where e.session_id = p_session_id;
  new_deadline := least(exam.due_date, exam_session.deadline + (clock_timestamp() - locked_since));
  update public.exam_sessions s
  set status = 'active', deadline = new_deadline, unlocked_at = clock_timestamp(), unlocks = s.unlocks || clock_timestamp(), unlocked_by = (select auth.uid())
  where s.id = p_session_id;
  if new_deadline <= clock_timestamp() then
    perform learning_private.submit_attempt(exam.id, exam_session.student_id, '{}');
    return 'submitted';
  end if;
  return 'active';
end;
$$;

create or replace function learning_private.limit_escalations() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.escalations e
      where e.group_id = new.group_id and e.student_id = new.student_id and e.created_at > now() - interval '1 day') >= 30 then
    raise exception 'Bạn đã gửi 30 câu hỏi cho giáo viên trong 24 giờ qua. Hãy chờ giáo viên trả lời trước khi gửi thêm.';
  end if;
  return new;
end;
$$;

create or replace function public.my_test_review(p_attempt_id uuid)
returns table (
  question_id uuid, order_index integer, question_type text, prompt text, options jsonb, my_answer text, is_correct boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  attempt_test uuid;
  attempt_answers jsonb;
begin
  select a.test_id, a.answers into attempt_test, attempt_answers
  from public.test_attempts a join public.tests t on t.id = a.test_id
  where a.id = p_attempt_id and a.student_id = (select auth.uid()) and learning_private.is_group_student(t.group_id)
    and a.status = 'graded' and t.due_date is not null and t.due_date <= now()
    and not public.active_test_lock(); -- rule 12
  if not found then
    raise insufficient_privilege;
  end if;
  -- Same rules as submit_test (answer_share); essay/speaking stay null.
  return query
  select q.id, q.order_index, q.question_type, q.prompt, q.options, attempt_answers ->> q.id::text,
    learning_private.answer_share(q.question_type, q.options, q.correct_answer, attempt_answers ->> q.id::text) = 1
  from public.test_questions q
  where q.test_id = attempt_test
  order by q.order_index;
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

drop policy if exists practice_sessions_read on public.practice_sessions;
create policy practice_sessions_read on public.practice_sessions for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (student_id = (select auth.uid()) and learning_private.is_group_student(group_id)
    and not (select public.active_test_lock())) -- rule 12: the AI feedback of earlier work
);
drop policy if exists weekly_reflections_create on public.weekly_reflections;
create policy weekly_reflections_create on public.weekly_reflections for insert to authenticated
with check (student_id = (select auth.uid()) and learning_private.is_group_student(group_id)
  and week_start between current_date - 60 and current_date + 60);
drop policy if exists weekly_reflections_update on public.weekly_reflections;
create policy weekly_reflections_update on public.weekly_reflections for update to authenticated
using (student_id = (select auth.uid()) and learning_private.is_group_student(group_id))
with check (student_id = (select auth.uid()) and learning_private.is_group_student(group_id)
  and week_start between current_date - 60 and current_date + 60);

-- not valid: rows written before this limit stay as they are.
alter table public.weekly_reflections drop constraint if exists weekly_reflections_plan_goals_size;
alter table public.weekly_reflections add constraint weekly_reflections_plan_goals_size check (octet_length(plan_goals::text) <= 200000) not valid;

grant update (joined_at) on public.memberships to service_role;

create table if not exists learning_private.stt_uploads (
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  calls integer not null default 0 check (calls >= 0),
  primary key (teacher_id, day)
);
alter table learning_private.stt_uploads enable row level security;
revoke all on table learning_private.stt_uploads from public, anon, authenticated, service_role;
-- Counts one speech-to-text upload; false once the teacher, or all teachers together, used the day's budget.
create or replace function public.bump_stt_upload(p_teacher_id uuid, p_cap integer, p_global_cap integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  bumped integer;
begin
  if p_cap is null or p_cap < 1 then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('stt_uploads', 0));
  if (select coalesce(sum(u.calls), 0) from learning_private.stt_uploads u where u.day = today) >= p_global_cap then
    return false;
  end if;
  insert into learning_private.stt_uploads as u (teacher_id, day, calls) values (p_teacher_id, today, 1)
  on conflict (teacher_id, day) do update set calls = u.calls + 1 where u.calls < p_cap
  returning u.calls into bumped;
  return bumped is not null;
end;
$$;
revoke all on function public.bump_stt_upload(uuid, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.bump_stt_upload(uuid, integer, integer) to service_role;

-- Candidate passages for the tutor's word search, best first: each word or substring found counts more the rarer it is in
-- the class's materials, so a long book cannot crowd out the one passage that matters. p_words match whole words,
-- p_parts substrings (scripts without spaces), p_folded word beginnings without Vietnamese accents. retriever.ts ranks them again.
create or replace function public.search_chunks(
  p_group_id uuid, p_words text[], p_parts text[], p_folded text[] default '{}', p_limit integer default 60
)
returns table (id uuid, material_id uuid, chunk_index integer, content text, page integer, start_ms integer)
-- security definer: mats asks material_visible (the RLS rule) once per material; RLS would ask it again for every passage, 5 s for a big class.
language sql stable security definer set search_path = '' as $$
  with mats as materialized (
    select m.id from public.materials m where m.group_id = p_group_id and public.material_visible(m.id)
  ), chunk as materialized (
    select c.id, c.fts, lower(c.content) as body, case when cardinality(p_folded) > 0 then
      to_tsvector('pg_catalog.simple', regexp_replace(translate(normalize(lower(c.content), NFD), 'đ', 'd'), U&'[\0300-\036F]', '', 'g')) end as plain
    from public.material_chunks c
    where c.group_id = p_group_id and c.material_id in (select mats.id from mats)
  ), hit as (
    select chunk.id, 'w' || t.term as term from chunk cross join unnest(p_words[1:20]) t(term)
      where chunk.fts @@ plainto_tsquery('pg_catalog.simple', t.term)
    union all
    select chunk.id, 'p' || t.term from chunk cross join unnest(p_parts[1:20]) t(term) where strpos(chunk.body, t.term) > 0
    union all
    select chunk.id, 'f' || t.term from chunk cross join unnest(p_folded[1:20]) t(term)
      -- By their first letters, so that "tenses" finds "tense"; retriever.ts drops what is too far off.
      where chunk.plain @@ to_tsquery('pg_catalog.simple', quote_literal(case when char_length(t.term) < 4 then t.term
        else left(t.term, greatest(4, char_length(t.term) - 3)) end) || case when char_length(t.term) < 4 then '' else ':*' end)
  ), weight as (
    select hit.term, ln(1 + (select count(*) from chunk)::numeric / count(*)) as value from hit group by hit.term
  ), best as (
    select hit.id, sum(weight.value) as score from hit join weight using (term) group by hit.id
  )
  select c.id, c.material_id, c.chunk_index, c.content, c.page, c.start_ms
  from best join public.material_chunks c on c.id = best.id
  order by best.score desc, c.material_id, c.chunk_index
  limit least(greatest(coalesce(p_limit, 60), 1), 100);
$$;
revoke all on function public.search_chunks(uuid, text[], text[], text[], integer) from public, anon, authenticated, service_role;
grant execute on function public.search_chunks(uuid, text[], text[], text[], integer) to authenticated;

commit;
