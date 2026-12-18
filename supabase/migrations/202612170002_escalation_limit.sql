-- Rate-limit escalations: at most 30 per student per group per rolling 24 hours (M2 audit).
-- Idempotent: safe to run more than once on an existing project.
begin;

-- Caps escalations per student per group per rolling day (no-AI mode and direct inserts alike).
create or replace function learning_private.limit_escalations() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.escalations e
      where e.group_id = new.group_id and e.student_id = new.student_id and e.created_at > now() - interval '1 day') >= 30 then
    raise exception 'Bạn đã gửi 30 câu hỏi cho giáo viên trong 24 giờ qua. Hãy chờ giáo viên trả lời trước khi gửi thêm.';
  end if;
  return new;
end;
$$;

revoke all on function learning_private.limit_escalations() from public, anon, authenticated, service_role;

drop trigger if exists limit_escalations on public.escalations;
create trigger limit_escalations
before insert on public.escalations for each row execute function learning_private.limit_escalations();

commit;
