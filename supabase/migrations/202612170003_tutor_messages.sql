-- Tutor chat history (C-24): written only by /api/chat with the server client; a student reads only their own rows.
-- Idempotent: safe to run more than once on an existing project.
begin;

create table if not exists public.tutor_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  role text not null constraint tutor_messages_role_check check (role in ('user', 'assistant')),
  content text not null constraint tutor_messages_content_check check (char_length(content) between 1 and 6000),
  response_type text constraint tutor_messages_response_type_check
    check (response_type in ('answer', 'escalated', 'refused', 'offtopic', 'no_ai')),
  citations jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index if not exists tutor_messages_owner_idx on public.tutor_messages (group_id, student_id, created_at desc);

alter table public.tutor_messages enable row level security;
revoke all on table public.tutor_messages from public, anon, authenticated, service_role;
grant select on public.tutor_messages to authenticated;
grant select, insert, delete on public.tutor_messages to service_role;

drop policy if exists tutor_messages_own on public.tutor_messages;
create policy tutor_messages_own on public.tutor_messages for select to authenticated
using (student_id = (select auth.uid()) and learning_private.is_group_student(group_id));

commit;
