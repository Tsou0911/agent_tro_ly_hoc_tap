-- Idempotent: safe to run more than once on an existing project.
-- The time a student spends away from an exam is stored in full: a repeated blur or visibility_hidden event raises away_ms.
-- Same signature and grants, so it can run before or after deploying.
begin;

create or replace function public.record_exam_events(p_student_id uuid, p_session_id uuid, p_events jsonb, p_ip text, p_user_agent text)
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
  heartbeat_room integer;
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

  select 100 + 4 * ceil(extract(epoch from clock_timestamp() - exam_session.started_at) / 60)::integer - count(*) into heartbeat_room
  from public.exam_events x where x.session_id = p_session_id and x.type = 'heartbeat';

  -- A retried batch resends the same seq numbers: each is stored once. No user agent here: the session keeps the first
  -- one and device_change another one.
  with stored as (
    insert into public.exam_events (session_id, seq, type, client_at, ip, meta)
    select p_session_id, e.seq, e.type, e.client_at, client_ip, case when e.type = 'heartbeat' then '{}' else coalesce(e.meta, '{}') end
    from (
      select b.*, row_number() over (partition by b.type = 'heartbeat' order by b.seq) as n
      from jsonb_to_recordset(p_events) as b(seq integer, type text, client_at timestamptz, meta jsonb)
    ) e
    where e.n <= case when e.type = 'heartbeat' then heartbeat_room else 2000 - exam_session.violations end
    on conflict (session_id, seq) do nothing
    returning seq, type
  )
  select max(seq), count(*) filter (where type <> 'heartbeat') into top_seq, added from stored;

  -- The page reports leaving after a few seconds, then sends the same event again with the longer time while the student
  -- stays away. Only a larger number counts, and it is never a second violation.
  update public.exam_events x set meta = jsonb_build_object('away_ms', later.ms::text)
  from (
    select e.seq, max(case when e.meta ->> 'away_ms' ~ '^[0-9]{1,9}$' then (e.meta ->> 'away_ms')::integer end) as ms
    from jsonb_to_recordset(p_events) as e(seq integer, type text, client_at timestamptz, meta jsonb)
    join public.exam_events s on s.session_id = p_session_id and s.seq = e.seq and s.type = e.type and s.client_at = e.client_at
    where e.type in ('blur', 'visibility_hidden')
    group by e.seq
  ) later
  where x.session_id = p_session_id and x.seq = later.seq
    and later.ms > case when x.meta ->> 'away_ms' ~ '^[0-9]{1,9}$' then (x.meta ->> 'away_ms')::integer else 0 end;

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

commit;
