-- Idempotent: safe to run more than once on an existing project.
begin;

-- S2-08: Vietnamese meanings made by AI for text of verified practice questions, shared by every student. Server only;
-- holds no student id. Writes are bounded by the self-learning AI caps.
-- To correct a wrong meaning the owner edits or removes its row in the SQL editor; the next request asks AI again.
create table if not exists public.translation_cache (
  language text not null
    constraint translation_cache_language_check check (language in ('en-US', 'zh-CN', 'ja-JP', 'ko-KR', 'de-DE')),
  source_text text not null
    constraint translation_cache_source_check check (char_length(source_text) between 1 and 300),
  meaning_vi text not null
    constraint translation_cache_meaning_check check (char_length(meaning_vi) between 1 and 1000),
  created_at timestamptz not null default now(),
  primary key (language, source_text)
);

alter table public.translation_cache enable row level security;
revoke all on table public.translation_cache from public, anon, authenticated, service_role;
grant select, insert on table public.translation_cache to service_role;

commit;
