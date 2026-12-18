-- C-19/C-20: SQL aim_periods matches the TS aimPeriods cases in src/lib/progress/aims.test.ts. Rolled back.
begin;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-0000000002aa', 'aim-teacher@example.test', '{"role":"teacher"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-0000000002a1', '00000000-0000-4000-8000-0000000002aa', 'Aim A');
insert into public.aims (id, group_id, title, start_date, end_date, target_listening, cadence) values
  ('00000000-0000-4000-8000-0000000002b1', '00000000-0000-4000-8000-0000000002a1', 'w', '2026-12-03', '2026-12-31', 1, 'weekly'),
  ('00000000-0000-4000-8000-0000000002b2', '00000000-0000-4000-8000-0000000002a1', 'd', '2026-12-01', '2026-12-28', 1, 'daily'),
  ('00000000-0000-4000-8000-0000000002b3', '00000000-0000-4000-8000-0000000002a1', 's', '2026-12-05', '2026-12-05', 1, 'weekly');
do $$
declare w text; d integer; one text;
begin
  select string_agg(period_index || ':' || period_start || '..' || period_end, ' ' order by period_index) into w
  from learning_private.aim_periods('00000000-0000-4000-8000-0000000002b1');
  if w <> '0:2026-12-03..2026-12-06 1:2026-12-07..2026-12-13 2:2026-12-14..2026-12-20 3:2026-12-21..2026-12-27 4:2026-12-28..2026-12-31'
  then raise exception 'FAIL weekly periods %', w; end if;
  select count(*) into d from learning_private.aim_periods('00000000-0000-4000-8000-0000000002b2');
  if d <> 28 then raise exception 'FAIL daily periods %', d; end if;
  select string_agg(period_start || '..' || period_end, ' ') into one from learning_private.aim_periods('00000000-0000-4000-8000-0000000002b3');
  if one <> '2026-12-05..2026-12-05' then raise exception 'FAIL single-day weekly %', one; end if;
  raise notice 'ok   aim_periods matches TS aimPeriods';
end $$;
select 'ALL AIM PERIOD CHECKS PASSED' as result;
rollback;
