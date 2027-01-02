-- Phase B: isolated self-learning LLM quota table/RPCs (10/student/day, 500/global/day) and STT metering on llm_usage.
-- Idempotent: safe to run more than once on an existing project.
begin;

-- 1. STT metering columns on public.llm_usage (transcribe() calls + audio seconds).
alter table public.llm_usage
  add column if not exists stt_calls integer not null default 0,
  add column if not exists stt_seconds integer not null default 0;

alter table public.llm_usage drop constraint if exists llm_usage_stt_calls_check;
alter table public.llm_usage add constraint llm_usage_stt_calls_check check (stt_calls >= 0);

alter table public.llm_usage drop constraint if exists llm_usage_stt_seconds_check;
alter table public.llm_usage add constraint llm_usage_stt_seconds_check check (stt_seconds >= 0);

create or replace function public.add_stt_usage(p_group_id uuid, p_seconds integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  secs integer := greatest(coalesce(p_seconds, 0), 0);
begin
  insert into public.llm_usage as u (group_id, day, source, calls, stt_calls, stt_seconds)
  values (p_group_id, today, 'trial', 0, 1, secs)
  on conflict (group_id, day, source) do update
    set stt_calls = u.stt_calls + 1,
        stt_seconds = u.stt_seconds + secs;
end;
$$;

-- 2. Isolated self-learning daily AI quota (no group_id, never reads teacher_llm_settings).
create table if not exists public.llm_self_usage (
  student_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  calls integer not null default 0 check (calls >= 0),
  prompt_tokens bigint not null default 0 check (prompt_tokens >= 0),
  completion_tokens bigint not null default 0 check (completion_tokens >= 0),
  primary key (student_id, day)
);

create index if not exists llm_self_usage_day_idx on public.llm_self_usage (day);

alter table public.llm_self_usage enable row level security;
revoke all on table public.llm_self_usage from public, anon, authenticated, service_role;

create or replace function public.bump_self_learn_llm_usage(
  p_student_id uuid, p_student_cap integer, p_global_cap integer
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  bumped integer;
begin
  if p_student_cap is null or p_student_cap < 1 or p_global_cap is null or p_global_cap < 1 then
    return false;
  end if;
  -- Dedicated advisory lock so self-learning never contends with classroom llm_usage.
  perform pg_advisory_xact_lock(hashtextextended('llm_self_usage:global', 0));
  if (select coalesce(sum(u.calls), 0) from public.llm_self_usage u where u.day = today) >= p_global_cap then
    return false;
  end if;
  insert into public.llm_self_usage as u (student_id, day, calls)
  values (p_student_id, today, 1)
  on conflict (student_id, day) do update set calls = u.calls + 1 where u.calls < p_student_cap
  returning u.calls into bumped;
  return bumped is not null;
end;
$$;

create or replace function public.add_self_llm_tokens(p_student_id uuid, p_prompt bigint, p_completion bigint)
returns void language sql security definer set search_path = '' as $$
  update public.llm_self_usage
  set prompt_tokens = prompt_tokens + greatest(coalesce(p_prompt, 0), 0),
      completion_tokens = completion_tokens + greatest(coalesce(p_completion, 0), 0)
  where student_id = p_student_id and day = (now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;

revoke all on function
  public.add_stt_usage(uuid, integer),
  public.bump_self_learn_llm_usage(uuid, integer, integer),
  public.add_self_llm_tokens(uuid, bigint, bigint)
from public, anon, authenticated, service_role;

grant execute on function
  public.add_stt_usage(uuid, integer),
  public.bump_self_learn_llm_usage(uuid, integer, integer),
  public.add_self_llm_tokens(uuid, bigint, bigint)
to service_role;

commit;
