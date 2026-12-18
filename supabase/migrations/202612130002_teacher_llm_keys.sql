-- C-13: teacher LLM key vault (encrypted keys) and daily usage counters.
-- Idempotent: safe to run more than once on an existing project.
begin;

create table if not exists public.teacher_llm_settings (
  teacher_id uuid primary key references public.profiles(id) on delete cascade,
  preset text not null check (preset ~ '^[a-z0-9_-]{1,40}$'),
  base_url text not null check (base_url ~ '^https://[^\s/?#@]+(/[^\s?#]*)?$' and char_length(base_url) <= 300),
  model_smart text not null check (char_length(btrim(model_smart)) between 1 and 200),
  model_fast text not null check (char_length(btrim(model_fast)) between 1 and 200),
  model_vision text check (model_vision is null or char_length(btrim(model_vision)) between 1 and 200),
  daily_cap_per_group integer not null default 100 check (daily_cap_per_group between 1 and 5000),
  key_ciphertext text not null check (key_ciphertext ~ '^[A-Za-z0-9+/]+={0,2}$' and char_length(key_ciphertext) <= 4096),
  key_iv text not null check (key_iv ~ '^[A-Za-z0-9+/]{16}$'),
  key_tag text not null check (key_tag ~ '^[A-Za-z0-9+/]{22}==$'),
  key_version smallint not null check (key_version >= 1),
  key_last4 text not null check (char_length(key_last4) between 0 and 4),
  status text not null default 'unverified' check (status in ('unverified', 'ok', 'invalid', 'quota_exhausted')),
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Daily AI usage per group and key source; day is the Asia/Ho_Chi_Minh date computed in code.
create table if not exists public.llm_usage (
  group_id uuid not null references public.groups(id) on delete cascade,
  day date not null,
  source text not null check (source in ('teacher', 'trial')),
  calls integer not null default 0 check (calls >= 0),
  prompt_tokens bigint not null default 0 check (prompt_tokens >= 0),
  completion_tokens bigint not null default 0 check (completion_tokens >= 0),
  primary key (group_id, day, source)
);

alter table public.teacher_llm_settings enable row level security;
alter table public.llm_usage enable row level security;

-- Keys: server only. No grant and no policy for anon/authenticated.
revoke all on table public.teacher_llm_settings, public.llm_usage from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.teacher_llm_settings to service_role;
grant select on public.llm_usage to authenticated;

drop policy if exists llm_usage_read on public.llm_usage;
create policy llm_usage_read on public.llm_usage for select to authenticated
using (learning_private.is_group_teacher(group_id));

commit;
