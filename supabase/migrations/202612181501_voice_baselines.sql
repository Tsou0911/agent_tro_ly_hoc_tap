-- M8-07: speech-timing samples of spoken exam answers (READ_ALOUD). Idempotent: safe to run more than once.
begin;

create table if not exists public.voice_baselines (
  session_id uuid not null references public.exam_sessions(id) on delete cascade,
  question_id uuid not null references public.test_questions(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  features jsonb not null constraint voice_baselines_features_check check (jsonb_typeof(features) = 'object'),
  created_at timestamptz not null default now(),
  primary key (session_id, question_id)
);
create index if not exists voice_baselines_student_idx on public.voice_baselines (student_id, created_at desc);
alter table public.voice_baselines enable row level security;
revoke all on public.voice_baselines from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.voice_baselines to service_role;

create or replace function public.record_consent(p_kind text, p_granted boolean, p_version text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student') then
    raise insufficient_privilege;
  end if;
  insert into public.consents (student_id, kind, granted, policy_version)
  values ((select auth.uid()), p_kind, p_granted, p_version);
  -- Withdrawing a baseline consent deletes the samples kept under it (M8-06, M8-07), however it is called.
  if p_kind = 'writing_baseline' and not p_granted then
    delete from public.writing_baselines w where w.student_id = (select auth.uid()); -- destructive: ok (runtime only: the student withdrew consent, rule 13; running this migration deletes nothing)
  elsif p_kind = 'voice_baseline' and not p_granted then
    delete from public.voice_baselines v where v.student_id = (select auth.uid()); -- destructive: ok (runtime only: the student withdrew consent, rule 13; running this migration deletes nothing)
  end if;
end;
$$;

commit;
