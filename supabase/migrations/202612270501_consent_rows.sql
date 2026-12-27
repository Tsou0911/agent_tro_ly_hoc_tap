-- Idempotent: safe to run more than once on an existing project.
-- Red-team round 5 (2026-12-27): repeating a consent choice no longer adds a row each time.
begin;

create or replace function public.record_consent(p_kind text, p_granted boolean, p_version text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'student') then
    raise insufficient_privilege;
  end if;
  -- The same choice sent again adds no row, and only 50 changes a day are kept; withdrawing always goes through.
  if (select row(c.granted, c.policy_version) is distinct from row(p_granted, p_version) from (select 1) one
      left join lateral (select granted, policy_version from public.consents
        where student_id = (select auth.uid()) and kind = p_kind order by created_at desc, id desc limit 1) c on true) then
    if p_granted and (select count(*) from public.consents c
        where c.student_id = (select auth.uid()) and c.created_at > now() - interval '1 day') >= 50 then
      raise exception 'Bạn đã đổi lựa chọn đồng ý quá nhiều lần hôm nay. Hãy thử lại vào ngày mai.';
    end if;
    insert into public.consents (student_id, kind, granted, policy_version, created_at)
    values ((select auth.uid()), p_kind, p_granted, p_version, clock_timestamp()); -- the latest row decides, also within one transaction
  end if;
  -- Withdrawing a baseline consent deletes the samples kept under it (M8-06, M8-07), however it is called.
  if p_kind = 'writing_baseline' and not p_granted then
    delete from public.writing_baselines w where w.student_id = (select auth.uid()); -- destructive: ok (runtime only: the student withdrew consent, rule 13; running this migration deletes nothing)
  elsif p_kind = 'voice_baseline' and not p_granted then
    delete from public.voice_baselines v where v.student_id = (select auth.uid()); -- destructive: ok (runtime only: the student withdrew consent, rule 13; running this migration deletes nothing)
  end if;
end;
$$;

commit;
