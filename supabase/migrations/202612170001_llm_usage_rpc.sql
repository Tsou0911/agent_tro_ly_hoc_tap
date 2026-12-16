-- C-14: atomic AI usage counter and token totals; server (service_role) only.
-- Idempotent: safe to run more than once on an existing project.
begin;

-- Atomic daily AI-call counter per group and key source (C-14). Day = Asia/Ho_Chi_Minh date.
-- Returns false once the group has used p_cap calls today; shared by every server instance.
create or replace function public.bump_llm_usage(p_group_id uuid, p_source text, p_cap integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  bumped integer;
begin
  if p_cap is null or p_cap < 1 then return false; end if;
  insert into public.llm_usage as u (group_id, day, source, calls)
  values (p_group_id, (now() at time zone 'Asia/Ho_Chi_Minh')::date, p_source, 1)
  on conflict (group_id, day, source) do update set calls = u.calls + 1 where u.calls < p_cap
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

revoke all on function public.bump_llm_usage(uuid, text, integer), public.add_llm_tokens(uuid, text, bigint, bigint)
from public, anon, authenticated, service_role;
grant execute on function public.bump_llm_usage(uuid, text, integer), public.add_llm_tokens(uuid, text, bigint, bigint)
to service_role;

commit;
