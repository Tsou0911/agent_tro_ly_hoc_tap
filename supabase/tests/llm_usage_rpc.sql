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
  perform public.bump_llm_usage('00000000-0000-4000-8000-0000000001a1', 'teacher', 1000);
  raise exception 'FAIL authenticated can bump';
exception when insufficient_privilege then
  raise notice 'ok   authenticated cannot call bump_llm_usage';
end $$;
reset role;

select 'ALL C-14 RPC CHECKS PASSED' as result;
rollback;
