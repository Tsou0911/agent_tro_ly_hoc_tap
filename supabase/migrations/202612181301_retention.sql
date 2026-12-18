-- M8-14: daily retention + finalizing abandoned exams. Idempotent: safe to run more than once.
begin;

drop function if exists public.run_retention();
-- M8-14: daily retention (PLATFORM_DESIGN §2.5), run by /api/cron/retention with the service role.
-- Finalizes exams left open past their deadline from the answers autosaved in time (submit_attempt grades only those),
-- deletes telemetry older than 180 days, and lists exam recordings older than a year for the route to remove from
-- Storage (objects must go through the Storage API, not a row delete). Locked sessions wait for the teacher (M8-10).
create function public.run_retention() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  open_session record;
  finalized integer := 0;
  events_deleted integer;
  old_recordings text[];
begin
  for open_session in
    select s.id, s.test_id, s.student_id from public.exam_sessions s
    where s.status = 'active' and s.deadline < now() - interval '5 minutes'
    order by s.deadline limit 500
  loop
    begin
      perform learning_private.submit_attempt(open_session.test_id, open_session.student_id, '{}'::jsonb);
      finalized := finalized + 1;
    exception when others then
      -- Not gradable (e.g. already has an attempt): close it so the sweep does not retry it every day.
      update public.exam_sessions s set status = 'expired' where s.id = open_session.id and s.status = 'active';
    end;
  end loop;
  delete from public.exam_events e where e.server_at < now() - interval '180 days'; -- destructive: ok (retention policy §2.5; runtime only, running the migration deletes nothing)
  get diagnostics events_deleted = row_count;
  select coalesce(array_agg(o.name), '{}') into old_recordings from (
    select o.name from storage.objects o
    where o.bucket_id = 'exam-recordings' and o.created_at < now() - interval '1 year'
    order by o.created_at limit 1000
  ) o;
  return jsonb_build_object('finalized', finalized, 'events_deleted', events_deleted, 'old_recordings', to_jsonb(old_recordings));
end;
$$;
revoke all on function public.run_retention() from public, anon, authenticated, service_role;
grant execute on function public.run_retention() to service_role;

commit;
