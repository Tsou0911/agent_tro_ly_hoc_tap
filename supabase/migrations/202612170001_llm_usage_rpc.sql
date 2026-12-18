-- C-14: atomic AI usage counters (group, teacher, student) and token totals; server (service_role) only.
-- Idempotent: safe to run more than once on an existing project.
begin;

-- Per-student daily AI calls (C-14). Written only by bump_student_llm_usage; nobody reads it directly.
create table if not exists public.llm_student_usage (
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  calls integer not null default 0 check (calls >= 0),
  primary key (group_id, student_id, day)
);

alter table public.llm_student_usage enable row level security;
revoke all on table public.llm_student_usage from public, anon, authenticated, service_role;

-- Earlier drafts of bump_llm_usage (local databases only); the 5-argument version replaces them.
drop function if exists public.bump_llm_usage(uuid, text, integer);
drop function if exists public.bump_llm_usage(uuid, text, integer, integer);
create index if not exists llm_usage_day_idx on public.llm_usage (day, source);

-- Atomic daily AI-call counters (C-14). Day = Asia/Ho_Chi_Minh date; shared by every server instance.
-- bump_llm_usage: false once the group used p_cap calls today on p_source, or (when set) once all groups of
-- the same teacher used p_owner_cap, or all groups together used p_global_cap calls today on p_source.
create or replace function public.bump_llm_usage(
  p_group_id uuid, p_source text, p_cap integer, p_owner_cap integer default null, p_global_cap integer default null
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  owner_id uuid;
  owner_used bigint;
  bumped integer;
begin
  if p_cap is null or p_cap < 1 then return false; end if;
  if p_global_cap is not null then
    -- Platform-wide budget (stops farming through many teacher accounts); one lock per source.
    perform pg_advisory_xact_lock(hashtextextended('llm_usage:' || p_source, 0));
    if (select coalesce(sum(u.calls), 0) from public.llm_usage u where u.day = today and u.source = p_source) >= p_global_cap then
      return false;
    end if;
  end if;
  if p_owner_cap is not null then
    select g.teacher_id into owner_id from public.groups g where g.id = p_group_id;
    -- Serializes one teacher's groups so parallel requests cannot overshoot the owner budget.
    perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 0));
    select coalesce(sum(u.calls), 0) into owner_used
    from public.llm_usage u join public.groups g on g.id = u.group_id
    where g.teacher_id = owner_id and u.source = p_source and u.day = today;
    if owner_used >= p_owner_cap then return false; end if;
  end if;
  insert into public.llm_usage as u (group_id, day, source, calls)
  values (p_group_id, today, p_source, 1)
  on conflict (group_id, day, source) do update set calls = u.calls + 1 where u.calls < p_cap
  returning u.calls into bumped;
  return bumped is not null;
end;
$$;

-- Per-student share of a group's AI calls, so one student cannot use up the class budget.
create or replace function public.bump_student_llm_usage(p_group_id uuid, p_student_id uuid, p_cap integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  bumped integer;
begin
  if p_cap is null or p_cap < 1 then return false; end if;
  insert into public.llm_student_usage as u (group_id, student_id, day, calls)
  values (p_group_id, p_student_id, (now() at time zone 'Asia/Ho_Chi_Minh')::date, 1)
  on conflict (group_id, student_id, day) do update set calls = u.calls + 1 where u.calls < p_cap
  returning u.calls into bumped;
  return bumped is not null;
end;
$$;

create or replace function public.add_llm_tokens(p_group_id uuid, p_source text, p_prompt bigint, p_completion bigint)
returns void language sql security definer set search_path = '' as $$
  update public.llm_usage
  set prompt_tokens = prompt_tokens + greatest(coalesce(p_prompt, 0), 0),
      completion_tokens = completion_tokens + greatest(coalesce(p_completion, 0), 0)
  where group_id = p_group_id and source = p_source and day = (now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;

revoke all on function public.bump_llm_usage(uuid, text, integer, integer, integer),
  public.bump_student_llm_usage(uuid, uuid, integer), public.add_llm_tokens(uuid, text, bigint, bigint)
from public, anon, authenticated, service_role;
grant execute on function public.bump_llm_usage(uuid, text, integer, integer, integer),
  public.bump_student_llm_usage(uuid, uuid, integer), public.add_llm_tokens(uuid, text, bigint, bigint)
to service_role;

commit;
