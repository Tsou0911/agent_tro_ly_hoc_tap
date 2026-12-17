-- M6-01: class join modes (auto | approval), invite expiry, class lock and membership status.
-- Only 'active' memberships grant a student access. A removed student who rejoins always comes back 'pending'.
-- Idempotent: safe to run more than once on an existing project. Existing memberships become 'active'.
begin;

alter table public.groups
  add column if not exists join_mode text not null default 'auto',
  add column if not exists invite_expires_at timestamptz,
  add column if not exists locked boolean not null default false;
alter table public.groups drop constraint if exists groups_join_mode_check;
alter table public.groups add constraint groups_join_mode_check check (join_mode in ('auto', 'approval'));

alter table public.memberships
  add column if not exists status text not null default 'active';
alter table public.memberships drop constraint if exists memberships_status_check;
alter table public.memberships add constraint memberships_status_check check (status in ('pending', 'active', 'removed'));

create or replace function learning_private.is_group_student(p_group_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m join public.profiles p on p.id = m.student_id
    where m.group_id = p_group_id and m.status = 'active' and p.id = (select auth.uid()) and p.role = 'student'
  );
$$;

-- Pending students count too: the teacher needs the applicant's name to approve. Removed students do not.
create or replace function learning_private.is_teacher_of_student(p_student_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.memberships m
    join public.groups g on g.id = m.group_id
    join public.profiles t on t.id = g.teacher_id
    join public.profiles s on s.id = m.student_id
    where s.id = p_student_id and s.role = 'student' and m.status in ('active', 'pending')
      and t.id = (select auth.uid()) and t.role = 'teacher'
  );
$$;

-- Return type changed from uuid to (group_id, status), so the function is recreated.
drop function if exists public.join_group(text);
create function public.join_group(p_code text)
returns table (group_id uuid, status text)
language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  target public.groups%rowtype;
  member_status text;
begin
  if not exists (select 1 from public.profiles p where p.id = caller_id and p.role = 'student') then
    raise insufficient_privilege;
  end if;

  select * into target from public.groups g where g.join_code = learning_private.normalize_join_code(p_code);
  if not found then
    raise exception 'invalid join code';
  end if;

  -- Members and open requests keep their state; a lock or an expired link only stops new requests.
  select m.status into member_status from public.memberships m
  where m.group_id = target.id and m.student_id = caller_id;
  if member_status in ('active', 'pending') then
    return query select target.id, member_status;
    return;
  end if;
  if target.locked then
    raise exception 'class locked';
  end if;
  if target.invite_expires_at is not null and target.invite_expires_at <= now() then
    raise exception 'invite expired';
  end if;

  -- A removed student never gets back in silently: the teacher approves again, whatever the join mode.
  member_status := case when target.join_mode = 'approval' or member_status = 'removed' then 'pending' else 'active' end;
  insert into public.memberships as m (group_id, student_id, status, joined_at)
  values (target.id, caller_id, member_status, now())
  on conflict on constraint memberships_pkey do update set status = excluded.status, joined_at = excluded.joined_at
  where m.status = 'removed';
  return query select target.id, member_status;
end;
$$;

revoke all on function public.join_group(text) from public, anon, authenticated, service_role;
grant execute on function public.join_group(text) to authenticated;

create or replace function public.aim_progress(p_aim_id uuid, p_student_id uuid)
returns table (tests integer, listening integer, writing integer, speaking_mins numeric, percent numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  group_id_found uuid;
begin
  select a.group_id into group_id_found from public.aims a where a.id = p_aim_id;
  if not found or not exists (
    select 1 from public.memberships m join public.profiles p on p.id = m.student_id
    where m.group_id = group_id_found and m.status = 'active' and p.id = p_student_id and p.role = 'student'
  ) then
    raise insufficient_privilege;
  end if;
  if not learning_private.is_group_teacher(group_id_found)
    and not (p_student_id = auth.uid() and learning_private.is_group_student(group_id_found)) then
    raise insufficient_privilege;
  end if;

  return query select * from learning_private.calculate_aim_progress(p_aim_id, p_student_id);
end;
$$;

create or replace function public.group_aim_progress(p_group_id uuid)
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
  join public.memberships m on m.group_id = a.group_id and m.status = 'active'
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

-- M6-02 class settings: the owning teacher updates these columns through /api/groups/settings (RLS below).
grant update (join_mode, invite_expires_at, locked, join_code) on public.groups to authenticated;
drop policy if exists groups_settings on public.groups;
create policy groups_settings on public.groups for update to authenticated
using (learning_private.is_group_teacher(id))
with check (learning_private.is_group_teacher(id));

-- M6-02 approve / reject / remove: /api/groups/members writes status with the server client after the ownership check.
grant update (status) on public.memberships to service_role;

commit;
