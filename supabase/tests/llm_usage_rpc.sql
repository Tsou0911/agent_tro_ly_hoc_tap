-- C-14: bump_llm_usage caps calls atomically; only service_role may call the RPCs. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000001aa', 'rpc-teacher@example.test', '{"role":"teacher"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000001a1', '00000000-0000-4000-8000-0000000001aa', 'RPC A');

set local role service_role;
do $$
declare g uuid := '00000000-0000-4000-8000-0000000001a1'; r boolean[];
begin
  r := array[
    public.bump_llm_usage(g, 'teacher', 2), public.bump_llm_usage(g, 'teacher', 2), public.bump_llm_usage(g, 'teacher', 2),
    public.bump_llm_usage(g, 'trial', 1), public.bump_llm_usage(g, 'trial', 0)];
  if r <> array[true, true, false, true, false] then raise exception 'FAIL bump results %', r; end if;
  perform public.add_llm_tokens(g, 'teacher', 100, 20);
  perform public.add_llm_tokens(g, 'teacher', -5, 7);
end $$;
reset role;
do $$
begin
  if (select row(calls, prompt_tokens, completion_tokens)::text from public.llm_usage
      where group_id = '00000000-0000-4000-8000-0000000001a1' and source = 'teacher') <> '(2,100,27)'
  then raise exception 'FAIL usage row'; end if;
  raise notice 'ok   bump caps at p_cap, tokens add, negatives ignored';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000001aa","role":"authenticated"}';
do $$
begin
  perform public.bump_llm_usage('00000000-0000-4000-8000-0000000001a1', 'teacher', 1000, null);
  raise exception 'FAIL authenticated can bump';
exception when insufficient_privilege then
  raise notice 'ok   authenticated cannot call bump_llm_usage';
end $$;
reset role;

-- Owner budget spans the teacher's groups; student cap is per student.
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000001a2', '00000000-0000-4000-8000-0000000001aa', 'RPC A2');
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000001cc', 'rpc-student@example.test', '{"role":"student"}');
set local role service_role;
do $$
declare g1 uuid := '00000000-0000-4000-8000-0000000001a1'; g2 uuid := '00000000-0000-4000-8000-0000000001a2';
  s uuid := '00000000-0000-4000-8000-0000000001cc'; r boolean[];
begin
  -- trial already has 1 call in g1 from above; owner cap 2 allows one more across both groups.
  r := array[public.bump_llm_usage(g2, 'trial', 10, 2), public.bump_llm_usage(g1, 'trial', 10, 2), public.bump_llm_usage(g2, 'trial', 10, null)];
  if r <> array[true, false, true] then raise exception 'FAIL owner cap %', r; end if;
  r := array[public.bump_student_llm_usage(g1, s, 2), public.bump_student_llm_usage(g1, s, 2), public.bump_student_llm_usage(g1, s, 2),
    public.bump_student_llm_usage(g2, s, 2)];
  if r <> array[true, true, false, true] then raise exception 'FAIL student cap %', r; end if;
  raise notice 'ok   owner budget across groups and per-student cap';
  perform public.refund_student_llm_usage(g1, s);
  r := array[public.bump_student_llm_usage(g1, s, 2), public.bump_student_llm_usage(g1, s, 2)];
  if r <> array[true, false] then raise exception 'FAIL student refund %', r; end if;
  perform public.bump_self_learn_llm_usage(s, 1, 1000000);
  perform public.refund_self_learn_llm_usage(s);
  perform public.refund_self_learn_llm_usage(s);
  r := array[public.bump_self_learn_llm_usage(s, 1, 1000000), public.bump_self_learn_llm_usage(s, 1, 1000000)];
  if r <> array[true, false] then raise exception 'FAIL self-learning refund %', r; end if;
  raise notice 'ok   a refund gives back exactly one call, never below zero';
end $$;
reset role;

-- Global trial budget across every group (function logic; grants are checked above).
do $$
declare g1 uuid := '00000000-0000-4000-8000-0000000001a1'; total bigint; r boolean;
begin
  select coalesce(sum(calls), 0) into total from public.llm_usage where day = (now() at time zone 'Asia/Ho_Chi_Minh')::date and source = 'trial';
  r := public.bump_llm_usage(g1, 'trial', 1000, null, total::integer);
  if r then raise exception 'FAIL global cap allowed a call at the limit'; end if;
  r := public.bump_llm_usage(g1, 'trial', 1000, null, total::integer + 1);
  if not r then raise exception 'FAIL global cap refused a call under the limit'; end if;
  raise notice 'ok   global trial budget';
end $$;

-- Escalation limit: 30 per student per group per 24 h, enforced for direct inserts by the student.
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-0000000001a1', '00000000-0000-4000-8000-0000000001cc');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000001cc","role":"authenticated"}';
do $$
begin
  for i in 1..30 loop
    insert into public.escalations (group_id, student_id, question) values
      ('00000000-0000-4000-8000-0000000001a1', '00000000-0000-4000-8000-0000000001cc', 'q' || i);
  end loop;
  begin
    insert into public.escalations (group_id, student_id, question) values
      ('00000000-0000-4000-8000-0000000001a1', '00000000-0000-4000-8000-0000000001cc', 'q31');
    raise exception 'FAIL 31st escalation accepted';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'ok   31st escalation in 24 h rejected';
  end;
end $$;
reset role;

select 'ALL C-14 RPC CHECKS PASSED' as result;
rollback;
