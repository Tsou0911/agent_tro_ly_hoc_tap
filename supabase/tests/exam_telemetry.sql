-- M8-04 + M8-02: record_exam_events (idempotent seq, foreign session, server signals, violation policy lock/submit/warn)
-- and tests only through an exam session (begin_test retired, list_test_questions teacher-only, one timer per test,
-- 3-hour end for an exam without time limit or due date). SEC-01: a proctored exam opens only through the service role.
-- Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000016aa', 'tm-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-0000000016ab', 'tm-student-a@example.test', '{"role":"student"}'),
  ('00000000-0000-4000-8000-0000000016ac', 'tm-student-b@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000016a1', '00000000-0000-4000-8000-0000000016aa', 'TM');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000016a1', '00000000-0000-4000-8000-0000000016ab'),
  ('00000000-0000-4000-8000-0000000016a1', '00000000-0000-4000-8000-0000000016ac');
insert into public.tests (id, group_id, creator_id, title, due_date, time_limit_mins, is_published, lockdown, violation_policy, max_violations) values
  ('00000000-0000-4000-8000-0000000016b1', '00000000-0000-4000-8000-0000000016a1', '00000000-0000-4000-8000-0000000016aa', 'Lock', now() + interval '1 day', 30, true, 'web', 'lock', 2),
  ('00000000-0000-4000-8000-0000000016b2', '00000000-0000-4000-8000-0000000016a1', '00000000-0000-4000-8000-0000000016aa', 'Submit', now() + interval '1 day', 30, true, 'web', 'submit', 1),
  ('00000000-0000-4000-8000-0000000016b3', '00000000-0000-4000-8000-0000000016a1', '00000000-0000-4000-8000-0000000016aa', 'Warn', now() + interval '1 day', 30, true, 'web', 'warn', 3),
  ('00000000-0000-4000-8000-0000000016b4', '00000000-0000-4000-8000-0000000016a1', '00000000-0000-4000-8000-0000000016aa', 'Open', now() + interval '1 day', 30, true, 'off', 'lock', 1),
  ('00000000-0000-4000-8000-0000000016b6', '00000000-0000-4000-8000-0000000016a1', '00000000-0000-4000-8000-0000000016aa', 'Untimed', null, null, true, 'off', 'warn', 3);
insert into public.test_questions (id, test_id, order_index, question_type, prompt, options, correct_answer, points) values
  ('00000000-0000-4000-8000-0000000016c1', '00000000-0000-4000-8000-0000000016b1', 1, 'mcq', 'Pick', '["right","wrong"]', 'right', 1),
  ('00000000-0000-4000-8000-0000000016c2', '00000000-0000-4000-8000-0000000016b2', 1, 'mcq', 'Pick', '["right","wrong"]', 'right', 1),
  ('00000000-0000-4000-8000-0000000016c3', '00000000-0000-4000-8000-0000000016b3', 1, 'mcq', 'Pick', '["right","wrong"]', 'right', 1),
  ('00000000-0000-4000-8000-0000000016c4', '00000000-0000-4000-8000-0000000016b4', 1, 'mcq', 'Pick', '["right","wrong"]', 'right', 1),
  ('00000000-0000-4000-8000-0000000016c6', '00000000-0000-4000-8000-0000000016b6', 1, 'mcq', 'Pick', '["right","wrong"]', 'right', 1);
-- Student B began Open with the retired begin_test before this release.
insert into learning_private.test_starts (test_id, student_id, started_at, deadline) values
  ('00000000-0000-4000-8000-0000000016b4', '00000000-0000-4000-8000-0000000016ac', now(), now() + interval '30 minutes');

-- Student A opens Lock and Submit, student B opens Warn: only the server may, after its SEB and consent checks.
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
do $$
begin
  perform public.start_exam('00000000-0000-4000-8000-0000000016b1', 'web', '00000000-0000-4000-8000-0000000016ab');
  perform public.save_exam_answers((public.start_exam('00000000-0000-4000-8000-0000000016b2', 'web', '00000000-0000-4000-8000-0000000016ab')).id,
    '{"00000000-0000-4000-8000-0000000016c2":"right"}', '00000000-0000-4000-8000-0000000016ab');
  begin
    perform public.submit_test('00000000-0000-4000-8000-0000000016b1', '{"00000000-0000-4000-8000-0000000016c1":"right"}', '00000000-0000-4000-8000-0000000016ac');
    raise exception 'FAIL submit_test without an exam session on a proctored test';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   submit_test needs the exam session for lockdown <> off';
  end;
  perform public.start_exam('00000000-0000-4000-8000-0000000016b3', 'web', '00000000-0000-4000-8000-0000000016ac');
  begin
    perform public.start_exam('00000000-0000-4000-8000-0000000016b1', 'web');
    raise exception 'FAIL a server call without p_student_id';
  exception when insufficient_privilege then
    raise notice 'ok   a server call must name the student';
  end;
  begin
    perform public.start_exam('00000000-0000-4000-8000-0000000016b1', 'web', '00000000-0000-4000-8000-0000000016aa');
    raise exception 'FAIL the server opened an exam for someone who is not a student of the group';
  exception when insufficient_privilege then
    raise notice 'ok   the named student must be an active student of the group';
  end;
end $$;

-- Student A calls the RPCs directly (anon key): refused on proctored tests, their own identity on lockdown = off.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000016ab","role":"authenticated"}';
do $$
declare
  sid uuid := (select s.id from public.exam_sessions s where s.test_id = '00000000-0000-4000-8000-0000000016b1');
  call text;
begin
  if sid is null then raise exception 'FAIL student A does not see the session'; end if;
  foreach call in array array[
    format('select public.start_exam(%L, ''web'', %L)', '00000000-0000-4000-8000-0000000016b1', '00000000-0000-4000-8000-0000000016ab'),
    format('select * from public.exam_questions(%L, %L)', sid, '00000000-0000-4000-8000-0000000016ab'),
    format('select public.save_exam_answers(%L, ''{}'', %L)', sid, '00000000-0000-4000-8000-0000000016ab'),
    format('select public.use_exam_audio_play(%L, %L, %L)', sid, sid, '00000000-0000-4000-8000-0000000016ab'),
    format('select public.save_exam_recording(%L, %L, ''webm'', null, %L)', sid, sid, '00000000-0000-4000-8000-0000000016ab'),
    format('select public.submit_test(%L, ''{}'', %L)', '00000000-0000-4000-8000-0000000016b1', '00000000-0000-4000-8000-0000000016ab')
  ] loop
    begin
      execute call;
      raise exception 'FAIL direct call allowed on a proctored test: %', call;
    exception when insufficient_privilege then
      if sqlerrm not like 'Bài thi có giám sát%' then
        raise exception 'FAIL refused for another reason (%): %', sqlerrm, call;
      end if;
    end;
  end loop;
  raise notice 'ok   the six exam RPCs refuse a direct call on a proctored test (SEC-01)';
  if (public.start_exam('00000000-0000-4000-8000-0000000016b4', 'web', '00000000-0000-4000-8000-0000000016ac')).student_id <> '00000000-0000-4000-8000-0000000016ab' then
    raise exception 'FAIL student A acted as student B';
  end if;
  raise notice 'ok   p_student_id is ignored for a student''s own call';
  if (select deadline - started_at from public.start_exam('00000000-0000-4000-8000-0000000016b6', 'web')) <> interval '3 hours' then
    raise exception 'FAIL an exam without time limit or due date has no 3-hour end';
  end if;
  raise notice 'ok   exam without time limit or due date ends after 3 hours, with its AI lock';
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000016ac","role":"authenticated"}';
do $$
begin
  begin
    perform public.begin_test('00000000-0000-4000-8000-0000000016b4');
    raise exception 'FAIL begin_test opened a test';
  exception when insufficient_privilege then
    raise notice 'ok   begin_test retired, also for lockdown = off';
  end;
  begin
    perform public.list_test_questions('00000000-0000-4000-8000-0000000016b4');
    raise exception 'FAIL a student listed questions outside an exam session';
  exception when insufficient_privilege then
    raise notice 'ok   list_test_questions refused to students';
  end;
  begin
    perform public.start_exam('00000000-0000-4000-8000-0000000016b4', 'web');
    raise exception 'FAIL start_exam gave a second timer after begin_test';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   start_exam refuses a test begun with begin_test';
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000016aa","role":"authenticated"}';
do $$
begin
  if (select count(*) from public.list_test_questions('00000000-0000-4000-8000-0000000016b1')) <> 1 then
    raise exception 'FAIL the teacher lost list_test_questions';
  end if;
  raise notice 'ok   list_test_questions still serves the teacher';
end $$;
reset role;

do $$
begin
  if has_function_privilege('authenticated', 'public.record_exam_events(uuid, uuid, jsonb, text, text)', 'execute')
    or not has_function_privilege('service_role', 'public.record_exam_events(uuid, uuid, jsonb, text, text)', 'execute')
    or has_table_privilege('authenticated', 'public.exam_events', 'select')
    or has_table_privilege('authenticated', 'public.exam_events', 'insert') then
    raise exception 'FAIL telemetry must be written by the service role only and never read by students';
  end if;
  raise notice 'ok   record_exam_events is service role only; students neither read nor write exam_events';
end $$;

create temp table tm_ids on commit drop as
select s.test_id, s.student_id, s.id from public.exam_sessions s where s.test_id::text like '00000000-0000-4000-8000-0000000016b_';
grant select on tm_ids to service_role;

-- As the owner, like the route's service-role call (record_exam_events checks the student itself).
do $$
declare
  a uuid := '00000000-0000-4000-8000-0000000016ab';
  b uuid := '00000000-0000-4000-8000-0000000016ac';
  sid uuid := (select id from tm_ids where test_id = '00000000-0000-4000-8000-0000000016b1');
  r jsonb;
begin
  r := public.record_exam_events(a, sid, '[{"seq":1,"type":"heartbeat"},{"seq":2,"type":"copy","client_at":"2026-12-17T09:00:00Z"}]', '203.0.113.7', 'UA-1');
  if r <> '{"violations":1,"max":2,"action":"warn"}'::jsonb then
    raise exception 'FAIL first batch: %', r;
  end if;
  r := public.record_exam_events(a, sid, '[{"seq":1,"type":"heartbeat"},{"seq":2,"type":"copy","client_at":"2026-12-17T09:00:00Z"}]', '203.0.113.7', 'UA-1');
  if r ->> 'action' <> 'none' or (r ->> 'violations')::integer <> 1
    or (select count(*) from public.exam_events where session_id = sid) <> 2
    or (select last_seq from public.exam_sessions where id = sid) <> 2 then
    raise exception 'FAIL retried batch stored or counted twice: %', r;
  end if;
  raise notice 'ok   a retried batch is stored and counted once (unique session_id, seq)';

  begin
    perform public.record_exam_events(b, sid, '[{"seq":3,"type":"heartbeat"}]', null, null);
    raise exception 'FAIL student B wrote telemetry into A''s session';
  exception when insufficient_privilege then
    raise notice 'ok   another student''s session refused';
  end;

  perform public.record_exam_events(a, sid, '[{"seq":3,"type":"heartbeat"}]', '203.0.113.99', 'UA-1');
  if exists (select 1 from public.exam_events where session_id = sid and seq < 0) then
    raise exception 'FAIL same /24 network flagged as an IP change';
  end if;
  perform public.record_exam_events(a, sid, '[{"seq":4,"type":"heartbeat"}]', '198.51.100.9', 'UA-2');
  perform public.record_exam_events(a, sid, '[{"seq":5,"type":"heartbeat"}]', '2001:db8::1', 'UA-3');
  if (select array_agg(type order by seq desc) from public.exam_events where session_id = sid and seq < 0) <> array['ip_change', 'device_change']
    or (select host(ip) from public.exam_sessions where id = sid) <> '203.0.113.7' then
    raise exception 'FAIL ip_change/device_change not recorded once against the first IP/UA';
  end if;
  raise notice 'ok   ip_change and device_change recorded once each, against the first IP and user agent';

  r := public.record_exam_events(a, sid, '[{"seq":6,"type":"paste"}]', '203.0.113.7', 'UA-1');
  if r ->> 'action' <> 'locked' or (select status from public.exam_sessions where id = sid) <> 'locked' then
    raise exception 'FAIL lock policy at max_violations: %', r;
  end if;
  r := public.record_exam_events(a, sid, '[{"seq":7,"type":"blur"}]', '203.0.113.7', 'UA-1');
  if r ->> 'action' <> 'locked' or exists (select 1 from public.exam_events where session_id = sid and seq = 7) then
    raise exception 'FAIL a locked session took more telemetry: %', r;
  end if;
  raise notice 'ok   policy lock: session locked at max_violations, later batches stored nothing';

  sid := (select id from tm_ids where test_id = '00000000-0000-4000-8000-0000000016b2');
  r := public.record_exam_events(a, sid, '[{"seq":1,"type":"fullscreen_exit"}]', '203.0.113.7', 'UA-1');
  if r ->> 'action' <> 'submitted' or (select status from public.exam_sessions where id = sid) <> 'submitted'
    or (select auto_score from public.test_attempts where test_id = '00000000-0000-4000-8000-0000000016b2' and student_id = a) <> 100
    or not exists (select 1 from public.activity_events where student_id = a and event_type = 'test_completed') then
    raise exception 'FAIL submit policy did not grade the drafts: %', r;
  end if;
  raise notice 'ok   policy submit: auto-submitted with the autosaved drafts graded';
  begin
    perform public.record_exam_events(a, sid, '[{"seq":2,"type":"heartbeat"}]', '203.0.113.7', 'UA-1');
    raise exception 'FAIL telemetry stored after the session was submitted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   a submitted session takes no more telemetry';
  end;

  begin
    perform public.record_exam_events(a, (select id from tm_ids where test_id = '00000000-0000-4000-8000-0000000016b4'), '[{"seq":1,"type":"copy"}]', null, null);
    raise exception 'FAIL telemetry stored for a test without lockdown';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   no telemetry for lockdown = off';
  end;

  -- Student B: warn never locks; text_injection counts; a second tab numbering the same seqs is flagged.
  sid := (select id from tm_ids where test_id = '00000000-0000-4000-8000-0000000016b3');
  r := public.record_exam_events(b, sid, '[{"seq":1,"type":"copy"},{"seq":2,"type":"cut"},{"seq":3,"type":"text_injection","meta":{"added":"57"}},{"seq":4,"type":"paste"}]', null, null);
  if r <> '{"violations":4,"max":3,"action":"warn"}'::jsonb or (select status from public.exam_sessions where id = sid) <> 'active' then
    raise exception 'FAIL warn policy: %', r;
  end if;
  raise notice 'ok   policy warn: warns past max_violations, session stays active';
  if exists (select 1 from public.exam_events e where e.session_id = sid and e.type = 'parallel_session') then
    raise exception 'FAIL parallel_session without any seq collision';
  end if;
  r := public.record_exam_events(b, sid, '[{"seq":4,"type":"heartbeat"},{"seq":5,"type":"heartbeat"}]', null, null);
  if (r ->> 'violations')::integer <> 4
    or (select e.meta ->> 'seq' from public.exam_events e where e.session_id = sid and e.type = 'parallel_session') <> '4' then
    raise exception 'FAIL parallel session not flagged on a seq collision: %', r;
  end if;
  raise notice 'ok   parallel_session when a stored seq comes again as another event';

  perform public.record_exam_events(b, sid, '[{"seq":6,"type":"blur","client_at":"2026-12-17T09:00:00Z","meta":{"away_ms":"4800"}}]', null, null);
  r := public.record_exam_events(b, sid, '[{"seq":6,"type":"blur","client_at":"2026-12-17T09:00:00Z","meta":{"away_ms":"30000"}},{"seq":6,"type":"blur","client_at":"2026-12-17T09:00:00Z","meta":{"away_ms":"300000"}}]', null, null);
  perform public.record_exam_events(b, sid, '[{"seq":6,"type":"blur","client_at":"2026-12-17T09:00:00Z","meta":{"away_ms":"100"}},{"seq":6,"type":"blur","client_at":"2026-12-17T09:00:00Z","meta":{"away_ms":"x"}}]', null, null);
  if r <> '{"violations":5,"max":3,"action":"none"}'::jsonb
    or (select e.meta ->> 'away_ms' from public.exam_events e where e.session_id = sid and e.seq = 6) <> '300000' then
    raise exception 'FAIL time away not raised to the longest, or counted as another violation: %', r;
  end if;
  raise notice 'ok   a repeated event raises the time away and is no second violation';

  begin
    perform public.record_exam_events(b, sid, '[{"seq":9,"type":"ip_change"}]', null, null);
    raise exception 'FAIL a client sent a server-only event type';
  exception when check_violation then
    raise notice 'ok   server-only types refused from the client';
  end;
  begin
    perform public.record_exam_events(b, sid, (select jsonb_agg(jsonb_build_object('seq', n, 'type', 'heartbeat')) from generate_series(10, 60) n), null, null);
    raise exception 'FAIL a batch of 51 events was accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   batch capped at 50 events';
  end;

  -- Flood: the session started just now, so 100 heartbeats + 4 for the first minute (1 to 2 minutes if the run is slow).
  for i in 1..5 loop
    r := public.record_exam_events(b, sid, (select jsonb_agg(jsonb_build_object('seq', 1000 + 50 * i + n, 'type', 'heartbeat', 'meta', '{"x":"y"}'::jsonb)) from generate_series(1, 50) n), null, 'UA-1');
  end loop;
  if r ->> 'action' <> 'none'
    or (select count(*) from public.exam_events e where e.session_id = sid and e.type = 'heartbeat') not between 104 and 108
    or exists (select 1 from public.exam_events e where e.session_id = sid and e.type = 'heartbeat' and (e.meta <> '{}' or e.user_agent is not null)) then
    raise exception 'FAIL heartbeat flood stored';
  end if;
  r := public.record_exam_events(b, sid, '[{"seq":5000,"type":"heartbeat"},{"seq":5001,"type":"copy"}]', null, null);
  if (r ->> 'violations')::integer <> 6 then
    raise exception 'FAIL a heartbeat flood hid a violation: %', r;
  end if;
  update public.exam_sessions s set started_at = s.started_at - interval '10 minutes' where s.id = sid;
  perform public.record_exam_events(b, sid, '[{"seq":5002,"type":"heartbeat"}]', null, null);
  if not exists (select 1 from public.exam_events e where e.session_id = sid and e.seq = 5002) then
    raise exception 'FAIL no room for heartbeats later in the exam';
  end if;
  raise notice 'ok   heartbeats capped by exam time, violations still counted';
  for i in 1..41 loop
    r := public.record_exam_events(b, sid, (select jsonb_agg(jsonb_build_object('seq', 10000 + 50 * i + n, 'type', 'blur')) from generate_series(1, 50) n), null, null);
  end loop;
  if (r ->> 'violations')::integer <> 2000
    or (select count(*) from public.exam_events e where e.session_id = sid and e.seq > 0 and e.type <> 'heartbeat') <> 2000 then
    raise exception 'FAIL violations past 2000 stored: %', r;
  end if;
  raise notice 'ok   2000 violations a session';
end $$;

-- A locked session neither resumes nor autosaves nor submits; the teacher unlocks it (M8-10).
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
do $$
begin
  begin
    perform public.start_exam('00000000-0000-4000-8000-0000000016b1', 'web', '00000000-0000-4000-8000-0000000016ab');
    raise exception 'FAIL start_exam resumed a locked session';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   start_exam refuses a locked session';
  end;
  begin
    perform public.save_exam_answers((select id from tm_ids where test_id = '00000000-0000-4000-8000-0000000016b1'), '{}', '00000000-0000-4000-8000-0000000016ab');
    raise exception 'FAIL autosave into a locked session';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   save_exam_answers refuses a locked session';
  end;
  begin
    perform public.submit_test('00000000-0000-4000-8000-0000000016b1', '{}', '00000000-0000-4000-8000-0000000016ab');
    raise exception 'FAIL submitted a locked session';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   submit_test refuses a locked session';
  end;
end $$;
reset role;

rollback;
