-- 202612270501: the same consent choice sent again adds no row; a change does.
begin;
-- PGlite's clock has only milliseconds: without a pause two choices can share a created_at and the latest is a coin toss.
create function pg_temp.choose(p_granted boolean, p_version text) returns void language plpgsql as $$
begin
  perform public.record_consent('exam_telemetry', p_granted, p_version);
  perform pg_sleep(0.003);
end $$;
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-4000-8000-0000000051ab', 'consent-rows@example.test', '{"role":"student","full_name":"A"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000051ab","role":"authenticated"}';
do $$
begin
  for i in 1..5 loop perform pg_temp.choose(true, 'v'); end loop;
  perform pg_temp.choose(false, 'v');
  perform pg_temp.choose(false, 'v');
  perform pg_temp.choose(true, 'v');
  perform pg_temp.choose(true, 'v2');
end $$;
reset role;
do $$
begin
  if (select array_agg(granted::text || policy_version order by created_at) from public.consents where student_id = '00000000-0000-4000-8000-0000000051ab')
    is distinct from array['truev', 'falsev', 'truev', 'truev2'] then
    raise exception 'FAIL consent rows';
  end if;
  raise notice 'ok   a repeated consent choice adds no row';
end $$;
set local role authenticated;
do $$
begin
  begin
    for i in 1..60 loop perform pg_temp.choose(i % 2 = 0, 'v'); end loop;
    raise exception 'FAIL consent changes are not limited';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  perform pg_temp.choose(false, 'v');
  raise notice 'ok   consent changes are limited, withdrawing is not';
end $$;
rollback;
