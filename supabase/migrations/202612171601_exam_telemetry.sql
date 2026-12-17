-- M8-04 + M8-02: exam telemetry (exam_events), the test's violation_policy applied on the server, and proctored tests
-- only through an exam session (closes the begin_test/submit_test bypass noted in M7-04). Security audit: begin_test
-- retired and list_test_questions teacher-only (one timer per test), start_exam refuses a test begun the old way, and
-- an exam without time limit or due date ends after 3 hours like its AI lock (rule 12). Idempotent.
begin;

-- M8-04: telemetry of an exam session. Only record_exam_events writes (called by /api/exam/telemetry with the service
-- role after the student and consent checks). Client events have seq > 0; server signals use fixed seq -1, -2, -3,
-- so each is stored at most once per session.
create table if not exists public.exam_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.exam_sessions(id) on delete cascade,
  seq integer not null,
  type text not null check (type in (
    'heartbeat', 'visibility_hidden', 'blur', 'fullscreen_exit', 'copy', 'paste', 'cut', 'contextmenu',
    'devtools_key', 'print_key', 'text_injection', 'ip_change', 'device_change', 'parallel_session'
  )),
  client_at timestamptz,
  server_at timestamptz not null default now(),
  ip inet,
  user_agent text check (char_length(user_agent) <= 1000),
  meta jsonb not null default '{}' check (jsonb_typeof(meta) = 'object'),
  constraint exam_events_seq_source check ((seq > 0) = (type not in ('ip_change', 'device_change', 'parallel_session'))),
  unique (session_id, seq)
);
alter table public.exam_events enable row level security;
-- No policy and no grant: students never read or write it directly (M8-05/M8-06 add the teacher's read path).
revoke all on public.exam_events from public, anon, authenticated, service_role;

-- M7-04 submit body, now for a given student so record_exam_events can auto-submit (policy 'submit'). Callers check
-- the student's membership first. A proctored test (lockdown <> 'off') is submitted only through its exam session.
drop function if exists learning_private.submit_attempt(uuid, uuid, jsonb);
create function learning_private.submit_attempt(p_test_id uuid, p_student_id uuid, p_answers jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  exam public.tests%rowtype;
  exam_session public.exam_sessions%rowtype;
  in_exam boolean;
  deadline_at timestamptz;
  submitted timestamptz;
  answers_by_id jsonb;
  earned_points numeric;
  total_points numeric;
  final_auto_score numeric;
  has_essay boolean;
  attempt_id_created uuid;
begin
  select * into exam from public.tests t where t.id = p_test_id;
  if not found or not exam.is_published or p_student_id is null then
    raise insufficient_privilege;
  end if;

  -- Serialize attempts for this student/test pair before checking submission and time.
  select * into exam_session from public.exam_sessions s
  where s.test_id = p_test_id and s.student_id = p_student_id for update;
  in_exam := found;
  if in_exam then
    if exam_session.status = 'submitted' then
      raise unique_violation using message = 'Bài kiểm tra đã được nộp.';
    end if;
    if exam_session.status <> 'active' then
      raise exception 'Phiên thi không còn mở.';
    end if;
    deadline_at := exam_session.deadline;
  else
    if exam.lockdown <> 'off' then
      raise exception 'Bài thi có giám sát chỉ làm và nộp được ở trang làm bài.';
    end if;
    select s.deadline into deadline_at from learning_private.test_starts s
    where s.test_id = p_test_id and s.student_id = p_student_id for update;
    if not found then
      raise exception 'Hãy bắt đầu bài kiểm tra trước khi nộp.';
    end if;
  end if;
  if exists (select 1 from public.test_attempts a where a.test_id = p_test_id and a.student_id = p_student_id) then
    raise unique_violation using message = 'Bài kiểm tra đã được nộp.';
  end if;
  submitted := clock_timestamp();
  if submitted >= least(deadline_at, exam.due_date) then
    if not in_exam then
      raise exception 'Bài kiểm tra đã hết hạn.';
    end if;
    -- The exam page submits itself at the deadline: only answers autosaved in time count.
    p_answers := '{}';
    submitted := least(deadline_at, exam.due_date);
  end if;

  answers_by_id := learning_private.checked_answers(p_test_id, p_answers);
  if in_exam then
    answers_by_id := exam_session.draft_answers || answers_by_id;
    update public.exam_sessions s set status = 'submitted' where s.id = exam_session.id;
  end if;

  select sum(q.points), bool_or(q.question_type in ('essay', 'speaking')),
    coalesce(sum(q.points * learning_private.answer_share(q.question_type, q.options, q.correct_answer, answers_by_id ->> q.id::text)), 0)
  into total_points, has_essay, earned_points
  from public.test_questions q where q.test_id = p_test_id;
  if total_points is null then
    raise exception 'Bài kiểm tra chưa có câu hỏi.';
  end if;
  final_auto_score := round(100 * earned_points / total_points, 2);

  insert into public.test_attempts (test_id, student_id, answers, auto_score, status, submitted_at)
  values (p_test_id, p_student_id, answers_by_id, final_auto_score, case when has_essay then 'submitted' else 'graded' end, submitted)
  returning id into attempt_id_created;

  insert into public.activity_events (group_id, student_id, event_type, metadata, created_at)
  values (
    exam.group_id, p_student_id, 'test_completed',
    jsonb_build_object('test_id', p_test_id, 'attempt_id', attempt_id_created), submitted
  );
  return attempt_id_created;
end;
$$;

-- Same signature as before: the caller must be a student of the test's group; the body is learning_private.submit_attempt.
create or replace function public.submit_test(p_test_id uuid, p_answers jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.tests t where t.id = p_test_id and t.is_published and learning_private.is_group_student(t.group_id)
  ) then
    raise insufficient_privilege;
  end if;
  return learning_private.submit_attempt(p_test_id, (select auth.uid()), p_answers);
end;
$$;

-- M8-04 audit: retired. A test runs only through start_exam (/api/exam), so a student has one timer per test; a
-- test_starts row made before this still submits until its deadline (submit_attempt).
create or replace function public.begin_test(p_test_id uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
begin
  raise insufficient_privilege;
end;
$$;

-- The teacher's view of a test's questions (no keys). M8-04 audit: students get questions only from exam_questions,
-- inside their exam session.
create or replace function public.list_test_questions(p_test_id uuid)
returns table (id uuid, test_id uuid, order_index integer, question_type text, prompt text, options jsonb, points numeric)
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.tests t where t.id = p_test_id and learning_private.is_group_teacher(t.group_id)
  ) then
    raise insufficient_privilege;
  end if;

  return query
  select q.id, q.test_id, q.order_index, q.question_type, q.prompt, q.options, q.points
  from public.test_questions q where q.test_id = p_test_id order by q.order_index;
end;
$$;

-- Starts (or resumes) the caller's exam session. order_seed is server-made and below 2^53 so JSON keeps it exact.
-- M8-02: a session locked by the violation policy does not resume; the teacher unlocks it (M8-10).
create or replace function public.start_exam(p_test_id uuid, p_client_kind text) returns public.exam_sessions
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  exam public.tests%rowtype;
  exam_session public.exam_sessions%rowtype;
  started timestamptz;
begin
  select * into exam from public.tests t where t.id = p_test_id;
  if not found or not exam.is_published or not learning_private.is_group_student(exam.group_id) then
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

-- M8-04 + M8-02: stores one telemetry batch (≤ 50 events) of the student's active proctored session, adds the
-- server-observed signals, then applies tests.violation_policy in the same transaction. Service role only: the route
-- checked the student and the current consent and took IP/user agent from the request, so a client cannot spoof them.
-- Violations = stored client events other than heartbeat; server signals feed the risk score (M8-05), not the policy.
-- action: 'none' | 'warn' | 'locked' (now or earlier) | 'submitted' (by this batch; a submitted session refuses more).
drop function if exists public.record_exam_events(uuid, uuid, jsonb, text, text);
create function public.record_exam_events(p_student_id uuid, p_session_id uuid, p_events jsonb, p_ip text, p_user_agent text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  exam_session public.exam_sessions%rowtype;
  exam public.tests%rowtype;
  client_ip inet := p_ip::inet;
  overlap_seq integer;
  top_seq integer;
  added integer;
  total integer;
  outcome text := 'none';
begin
  -- Row lock: batches of one session apply one after another, so counts and the policy see every earlier batch.
  select * into exam_session from public.exam_sessions s
  where s.id = p_session_id and s.student_id = p_student_id for update;
  select * into exam from public.tests t where t.id = exam_session.test_id;
  if exam_session.id is null or not exists (
    select 1 from public.memberships m
    where m.group_id = exam.group_id and m.student_id = p_student_id and m.status = 'active'
  ) then
    raise insufficient_privilege;
  end if;
  if exam.lockdown = 'off' then
    raise exception 'Bài thi này không có giám sát.';
  end if;
  -- A late batch or another tab still learns that the session is locked.
  if exam_session.status = 'locked' then
    return jsonb_build_object('violations', exam_session.violations, 'max', exam.max_violations, 'action', 'locked');
  end if;
  if exam_session.status <> 'active' then
    raise exception 'Phiên thi không còn mở.';
  end if;
  if clock_timestamp() >= exam_session.deadline then
    raise exception 'Bài kiểm tra đã hết hạn.';
  end if;
  if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) not between 1 and 50 then
    raise exception 'Dữ liệu giám sát không hợp lệ.';
  end if;

  -- PARALLEL_SESSION: a stored seq comes again with another type or time. A retry resends identical events, but a
  -- second tab or device numbers from the same last_seq, so its events collide with the first one's.
  select min(e.seq) into overlap_seq
  from jsonb_to_recordset(p_events) as e(seq integer, type text, client_at timestamptz)
  join public.exam_events x on x.session_id = p_session_id and x.seq = e.seq
  where x.type <> e.type or x.client_at is distinct from e.client_at;

  -- A retried batch resends the same seq numbers: each is stored once.
  with stored as (
    insert into public.exam_events (session_id, seq, type, client_at, ip, user_agent, meta)
    select p_session_id, e.seq, e.type, e.client_at, client_ip, p_user_agent, coalesce(e.meta, '{}')
    from jsonb_to_recordset(p_events) as e(seq integer, type text, client_at timestamptz, meta jsonb)
    on conflict (session_id, seq) do nothing
    returning seq, type
  )
  select max(seq), count(*) filter (where type <> 'heartbeat') into top_seq, added from stored;

  -- Server signals (PLATFORM_DESIGN §3.3), compared with the first IP/user agent the session reported.
  -- IP: another /24 (IPv4) or /64 (IPv6) network; a different family is never contained, so it counts too.
  if client_ip is not null and exam_session.ip is not null
    and not (client_ip <<= set_masklen(exam_session.ip, case family(exam_session.ip) when 4 then 24 else 64 end)) then
    insert into public.exam_events (session_id, seq, type, ip, user_agent, meta)
    values (p_session_id, -1, 'ip_change', client_ip, p_user_agent, jsonb_build_object('first_ip', host(exam_session.ip)))
    on conflict (session_id, seq) do nothing;
  end if;
  if p_user_agent is not null and exam_session.user_agent is not null and p_user_agent <> exam_session.user_agent then
    insert into public.exam_events (session_id, seq, type, ip, user_agent)
    values (p_session_id, -2, 'device_change', client_ip, p_user_agent)
    on conflict (session_id, seq) do nothing;
  end if;
  if overlap_seq is not null then
    insert into public.exam_events (session_id, seq, type, ip, user_agent, meta)
    values (p_session_id, -3, 'parallel_session', client_ip, p_user_agent, jsonb_build_object('seq', overlap_seq))
    on conflict (session_id, seq) do nothing;
  end if;

  update public.exam_sessions s set
    last_seq = greatest(s.last_seq, coalesce(top_seq, 0)),
    last_heartbeat_at = clock_timestamp(),
    violations = s.violations + added,
    ip = coalesce(s.ip, client_ip),
    user_agent = coalesce(s.user_agent, p_user_agent)
  where s.id = p_session_id
  returning s.violations into total;

  if added > 0 and exam.violation_policy <> 'log' then
    outcome := 'warn';
    if total >= exam.max_violations and exam.violation_policy = 'lock' then
      update public.exam_sessions s set status = 'locked' where s.id = p_session_id;
      outcome := 'locked';
    elsif total >= exam.max_violations and exam.violation_policy = 'submit' then
      -- Same grading as a normal submit: the autosaved drafts are graded.
      perform learning_private.submit_attempt(exam.id, p_student_id, '{}');
      outcome := 'submitted';
    end if;
  end if;
  return jsonb_build_object('violations', total, 'max', exam.max_violations, 'action', outcome);
end;
$$;

revoke all on function learning_private.submit_attempt(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.record_exam_events(uuid, uuid, jsonb, text, text)
from public, anon, authenticated, service_role;
grant execute on function public.record_exam_events(uuid, uuid, jsonb, text, text) to service_role;

commit;
