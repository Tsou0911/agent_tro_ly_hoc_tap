-- M8-08: Safe Exam Browser Config Keys for lockdown='strict' tests. Idempotent: safe to run more than once.
begin;

-- M8-08: Safe Exam Browser Config Key of a lockdown='strict' test. Only service_role reads it (src/lib/exam/seb.ts):
-- whoever knows the key can forge SEB's request header, so no student, and no browser, ever gets it.
create table if not exists public.test_seb_keys (
  test_id uuid primary key references public.tests(id) on delete cascade,
  config_key text not null check (config_key ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.test_seb_keys enable row level security;
revoke all on public.test_seb_keys from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.test_seb_keys to service_role;

commit;
