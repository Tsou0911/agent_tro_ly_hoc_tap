-- 202612270801: only the server writes names, and no API role can change a role.
begin;
do $$
begin
  if not has_column_privilege('service_role', 'public.profiles', 'full_name', 'update')
    or not has_column_privilege('service_role', 'public.profiles', 'nickname', 'update')
    or not has_column_privilege('authenticated', 'public.profiles', 'nickname', 'select')
    or has_column_privilege('service_role', 'public.profiles', 'role', 'update')
    or has_any_column_privilege('authenticated', 'public.profiles', 'update')
    or has_any_column_privilege('anon', 'public.profiles', 'update') then
    raise exception 'FAIL profile grants';
  end if;
  raise notice 'ok   only the server edits names, and never a role';
end $$;
rollback;
