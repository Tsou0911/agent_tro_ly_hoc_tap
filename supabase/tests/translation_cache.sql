-- S2-08: only the server reads and writes translation_cache. Rolled back.
begin;

set local role service_role;
insert into public.translation_cache (language, source_text, meaning_vi) values ('en-US', 'bridge', 'cây cầu');
do $$
begin
  if (select meaning_vi from public.translation_cache where source_text = 'bridge') is distinct from 'cây cầu' then raise exception 'FAIL server cannot read'; end if;
  raise notice 'ok   server saves and reads a meaning';
  begin
    insert into public.translation_cache (language, source_text, meaning_vi) values ('en-US', repeat('a', 301), 'x');
    raise exception 'FAIL long text accepted';
  exception when check_violation then raise notice 'ok   text over 300 characters is refused';
  end;
end $$;
reset role;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if has_table_privilege(r, 'public.translation_cache', 'select, insert, update, delete') then raise exception 'FAIL % has access', r; end if;
  end loop;
  raise notice 'ok   anon and authenticated have no access';
end $$;

rollback;
