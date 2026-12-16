-- C-19: recurring aims (once | daily | weekly).
-- Targets apply to each period; progress RPCs report the current period plus period history.
-- Idempotent: safe to run more than once on an existing project.
begin;

alter table public.aims
  add column if not exists cadence text not null default 'once';

alter table public.aims drop constraint if exists aims_cadence_check;
alter table public.aims add constraint aims_cadence_check check (cadence in ('once', 'daily', 'weekly'));

alter table public.aims drop constraint if exists aims_cadence_span;
alter table public.aims add constraint aims_cadence_span check (
  cadence = 'once'
  or (cadence = 'daily' and end_date - start_date <= 365)
  or (cadence = 'weekly' and end_date - start_date <= 370)
);

grant insert (id, group_id, title, description, start_date, end_date,
  target_tests, target_min_score, target_listening, target_writing, target_speaking_mins, cadence)
on public.aims to authenticated;

-- Progress inside one VN-local date window [p_from, p_to].
create or replace function learning_private.calculate_window_progress(
  p_aim_id uuid, p_student_id uuid, p_from date, p_to date
)
returns table (tests integer, listening integer, writing integer, speaking_mins numeric, percent numeric)
language sql stable set search_path = '' as $$
  with target as (
    select a.*,
      p_from::timestamp at time zone 'Asia/Ho_Chi_Minh' as starts_at,
      (p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh' as ends_before
    from public.aims a where a.id = p_aim_id
  ),
  totals as (
    select a.*,
      (select count(*)::integer
       from public.test_attempts ta join public.tests t on t.id = ta.test_id
       where t.group_id = a.group_id and ta.student_id = p_student_id and ta.status = 'graded'
         and coalesce(ta.teacher_score, ta.auto_score) >= a.target_min_score
         and ta.submitted_at >= a.starts_at and ta.submitted_at < a.ends_before) as tests_done,
      practice.listening_done, practice.writing_done, practice.minutes_spoken
    from target a
    cross join lateral (
      select count(*) filter (where p.mode = 'listening')::integer as listening_done,
        count(*) filter (where p.mode = 'writing')::integer as writing_done,
        coalesce(sum(p.duration_seconds) filter (where p.mode = 'speaking'), 0)::numeric / 60 as minutes_spoken
      from public.practice_sessions p
      where p.group_id = a.group_id and p.student_id = p_student_id
        and p.created_at >= a.starts_at and p.created_at < a.ends_before
    ) practice
  )
  select t.tests_done, t.listening_done, t.writing_done, t.minutes_spoken,
    (select coalesce(100 * avg(least(1, metric.done / metric.goal)), 0)
     from (values
       (t.tests_done::numeric, t.target_tests),
       (t.listening_done::numeric, t.target_listening),
       (t.writing_done::numeric, t.target_writing),
       (t.minutes_spoken, t.target_speaking_mins)
     ) metric(done, goal)
     where metric.goal > 0)
  from totals t;
$$;

-- All periods of an aim, 0-based. Weeks run Monday–Sunday, clipped to the aim's dates.
create or replace function learning_private.aim_periods(p_aim_id uuid)
returns table (period_index integer, period_start date, period_end date)
language sql stable set search_path = '' as $$
  select (row_number() over (order by span.starts) - 1)::integer, span.starts, span.ends
  from public.aims a
  cross join lateral (
    select a.start_date as starts, a.end_date as ends
    where a.cadence = 'once'
    union all
    select a.start_date + day_offset, a.start_date + day_offset
    from generate_series(0, a.end_date - a.start_date) day_offset
    where a.cadence = 'daily'
    union all
    select greatest(monday, a.start_date), least(monday + 6, a.end_date)
    from generate_series(0, (a.end_date - (a.start_date - (extract(isodow from a.start_date)::integer - 1))) / 7) week_offset
    cross join lateral (
      select a.start_date - (extract(isodow from a.start_date)::integer - 1) + 7 * week_offset as monday
    ) week
    where a.cadence = 'weekly'
  ) span
  where a.id = p_aim_id;
$$;

-- Current period: the first one before the aim starts, the last one after it ends, else the one holding today (VN).
create or replace function learning_private.aim_current_period(p_aim_id uuid)
returns table (period_index integer, period_start date, period_end date)
language sql stable set search_path = '' as $$
  select per.period_index, per.period_start, per.period_end
  from public.aims a
  cross join lateral learning_private.aim_periods(a.id) per
  where a.id = p_aim_id
    and per.period_start <= greatest((now() at time zone 'Asia/Ho_Chi_Minh')::date, a.start_date)
  order by per.period_start desc
  limit 1;
$$;

-- The public progress RPCs authorize the pair before using this shared calculation.
-- Same signature as before; now reports the current period (unchanged for cadence 'once').
create or replace function learning_private.calculate_aim_progress(p_aim_id uuid, p_student_id uuid)
returns table (tests integer, listening integer, writing integer, speaking_mins numeric, percent numeric)
language sql stable set search_path = '' as $$
  select w.tests, w.listening, w.writing, w.speaking_mins, w.percent
  from learning_private.aim_current_period(p_aim_id) cp
  cross join lateral learning_private.calculate_window_progress(p_aim_id, p_student_id, cp.period_start, cp.period_end) w;
$$;

drop function if exists public.group_aim_progress(uuid);
create function public.group_aim_progress(p_group_id uuid)
returns table (
  aim_id uuid, student_id uuid, tests integer, listening integer, writing integer, speaking_mins numeric, percent numeric,
  period_start date, period_end date, periods_done integer, periods_elapsed integer, periods_total integer, streak integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  is_teacher boolean := learning_private.is_group_teacher(p_group_id);
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if not is_teacher and not learning_private.is_group_student(p_group_id) then
    raise insufficient_privilege;
  end if;

  return query
  select a.id, m.student_id,
    cur.tests, cur.listening, cur.writing, cur.speaking_mins, cur.percent,
    cp.period_start, cp.period_end,
    hist.done_count, hist.elapsed_count, span.total_count,
    greatest(0, run.start_index - coalesce(hist.last_miss, -1))::integer
  from public.aims a
  join public.memberships m on m.group_id = a.group_id
  join public.profiles p on p.id = m.student_id and p.role = 'student'
  cross join lateral learning_private.aim_current_period(a.id) cp
  cross join lateral learning_private.calculate_window_progress(a.id, m.student_id, cp.period_start, cp.period_end) cur
  cross join lateral (select count(*)::integer as total_count from learning_private.aim_periods(a.id)) span
  -- A running period that is not met yet does not break the streak.
  cross join lateral (
    select case when cur.percent >= 100 or today > a.end_date then cp.period_index else cp.period_index - 1 end as start_index
  ) run
  cross join lateral (
    select count(*)::integer as elapsed_count,
      (count(*) filter (where w.percent >= 100))::integer as done_count,
      max(per.period_index) filter (where w.percent < 100 and per.period_index <= run.start_index) as last_miss
    from learning_private.aim_periods(a.id) per
    cross join lateral learning_private.calculate_window_progress(a.id, m.student_id, per.period_start, per.period_end) w
    where per.period_start <= today
  ) hist
  where a.group_id = p_group_id and (is_teacher or m.student_id = caller_id)
  order by a.end_date desc, a.id, m.student_id;
end;
$$;

revoke all on function
  learning_private.calculate_window_progress(uuid, uuid, date, date),
  learning_private.aim_periods(uuid),
  learning_private.aim_current_period(uuid),
  learning_private.calculate_aim_progress(uuid, uuid)
from public, anon, authenticated, service_role, supabase_auth_admin;
revoke all on function public.group_aim_progress(uuid) from public, anon, authenticated, service_role;
grant execute on function public.group_aim_progress(uuid) to authenticated;

commit;
