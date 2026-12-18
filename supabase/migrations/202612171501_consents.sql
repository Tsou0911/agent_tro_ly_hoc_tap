-- M8-01: consents (telemetry for proctored exams, voice/writing baselines). Idempotent: safe to run more than once.
begin;

-- M8-01: consent records (rule 13). Insert-only: the latest row per (student, kind) is the current answer and the
-- history stays as evidence. Written only through record_consent; students read their own rows.
create table if not exists public.consents (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('exam_telemetry', 'voice_baseline', 'writing_baseline')),
  granted boolean not null,
  policy_version text not null check (char_length(policy_version) between 1 and 40),
  created_at timestamptz not null default now()
);
create index if not exists consents_student_idx on public.consents (student_id, kind, created_at desc);
alter table public.consents enable row level security;
revoke all on public.consents from public, anon, authenticated, service_role;
grant select on public.consents to authenticated, service_role;
drop policy if exists consents_own on public.consents;
create policy consents_own on public.consents for select to authenticated
using (student_id = (select auth.uid()));

drop function if exists public.record_consent(text, boolean, text);
create function public.record_consent(p_kind text, p_granted boolean, p_version text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student') then
    raise insufficient_privilege;
  end if;
  insert into public.consents (student_id, kind, granted, policy_version)
  values ((select auth.uid()), p_kind, p_granted, p_version);
end;
$$;
revoke all on function public.record_consent(text, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.record_consent(text, boolean, text) to authenticated;

commit;
