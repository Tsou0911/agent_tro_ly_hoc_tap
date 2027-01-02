-- Idempotent: safe to run more than once on an existing project.
-- Caps per class multiply by the number of classes: one teacher and one student account could fill the 500 MB database in a day.
-- Existing rows stay; an account already over a cap only cannot add more.
begin;

create or replace function learning_private.limit_escalations() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- One at a time per student, or parallel requests would all see the old count.
  perform pg_advisory_xact_lock(hashtextextended('rows:escalations:' || new.student_id, 0));
  if (select count(*) from public.escalations e
      where e.student_id = new.student_id and e.created_at > now() - interval '1 day') >= 30 then
    raise exception 'Bạn đã gửi 30 câu hỏi cho giáo viên trong 24 giờ qua. Hãy chờ giáo viên trả lời trước khi gửi thêm.';
  end if;
  return new;
end;
$$;

drop trigger if exists limit_rows on public.groups;
create trigger limit_rows before insert on public.groups
for each row execute function learning_private.limit_rows('teacher_id', '30');
drop trigger if exists limit_rows on public.aims;
create trigger limit_rows before insert on public.aims
for each row execute function learning_private.limit_rows('group_id', '100');
drop trigger if exists limit_rows on public.lesson_hints;
create trigger limit_rows before insert on public.lesson_hints
for each row execute function learning_private.limit_rows('group_id', '200');
drop trigger if exists limit_rows on public.tests;
create trigger limit_rows before insert on public.tests
for each row execute function learning_private.limit_rows('creator_id', '20', '1 day');

-- Two rows a turn. Refused and off-topic turns use no AI, so no other cap covers them.
create index if not exists tutor_messages_student_idx on public.tutor_messages (student_id, created_at);
create index if not exists mewmew_messages_student_idx on public.mewmew_messages (student_id, created_at);
drop trigger if exists limit_rows on public.tutor_messages;
create trigger limit_rows before insert on public.tutor_messages
for each row execute function learning_private.limit_rows('student_id', '400', '1 day');
drop trigger if exists limit_rows on public.mewmew_messages;
create trigger limit_rows before insert on public.mewmew_messages
for each row execute function learning_private.limit_rows('student_id', '400', '1 day');

commit;
