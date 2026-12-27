-- 202612270601: the server role moves a due date and never reads answer keys.
begin;
do $$
begin
  if not has_column_privilege('service_role', 'public.tests', 'due_date', 'update')
    or has_any_column_privilege('service_role', 'public.test_questions', 'select')
    or has_column_privilege('authenticated', 'public.tests', 'due_date', 'update') then
    raise exception 'FAIL server grants';
  end if;
  raise notice 'ok   only the server moves a draft''s due date, and it cannot read answer keys';
end $$;
rollback;
