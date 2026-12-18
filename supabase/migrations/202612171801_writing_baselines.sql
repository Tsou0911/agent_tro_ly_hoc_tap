-- M8-06: writing-style baselines (features only). Idempotent: safe to run more than once.
begin;

-- M8-06: writing-style features (src/lib/integrity/style.ts) of a student's writing practice, kept only with their
-- writing_baseline consent and deleted when it is withdrawn. Never the text itself. Only the server reads it.
create table if not exists public.writing_baselines (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  source_id uuid not null unique references public.practice_sessions(id) on delete cascade,
  features jsonb not null check (jsonb_typeof(features) = 'object'),
  created_at timestamptz not null default now()
);
create index if not exists writing_baselines_student_idx on public.writing_baselines (student_id, created_at desc);
alter table public.writing_baselines enable row level security;
revoke all on public.writing_baselines from public, anon, authenticated, service_role;
grant select, insert, delete on public.writing_baselines to service_role;

commit;
