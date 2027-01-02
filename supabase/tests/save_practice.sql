-- save_practice: session and mastery together or not at all, server only; refund_exam_recording is server only. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000e0a', 'sp-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-000000000e0b', 'sp-student@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name) values
  ('00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000e0a', 'SP');
insert into public.memberships (group_id, student_id) values
  ('00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000e0b');

create function pg_temp.save(p_id uuid, p_mastery numeric) returns uuid language sql as $$
  select public.save_practice(p_id, '00000000-0000-4000-8000-000000000e01', '00000000-0000-4000-8000-000000000e0b',
    'writing', 'Topic', 'Work', 60, '{"feedback":"ok"}', null, 'writing', p_mastery)
$$;

set local role service_role;
do $$
declare a uuid := '00000000-0000-4000-8000-000000000e11'; b uuid := '00000000-0000-4000-8000-000000000e12';
begin
  perform pg_temp.save(a, 0.4);
  begin
    perform pg_temp.save(a, 0.9);
    raise exception 'FAIL the same session was saved twice';
  exception when unique_violation then null;
  end;
  begin
    perform pg_temp.save(b, 2);
    raise exception 'FAIL mastery over 1 accepted';
  exception when check_violation then null;
  end;
  if (select count(*) from public.practice_sessions where id in (a, b)) <> 1
    or (select mastery_prob from public.skill_mastery where student_id = '00000000-0000-4000-8000-000000000e0b') <> 0.4 then
    raise exception 'FAIL a refused save left rows behind';
  end if;
  perform pg_temp.save(b, 0.5);
  if (select mastery_prob from public.skill_mastery where student_id = '00000000-0000-4000-8000-000000000e0b') <> 0.5 then
    raise exception 'FAIL mastery not updated';
  end if;
  raise notice 'ok   session and mastery are saved together or not at all';
end $$;
reset role;

do $$
declare r text; f text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach f in array array['save_practice', 'refund_exam_recording', 'refund_student_llm_usage', 'refund_self_learn_llm_usage'] loop
      if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f and has_function_privilege(r, p.oid, 'execute')) then
        raise exception 'FAIL % can call %', r, f;
      end if;
    end loop;
  end loop;
  raise notice 'ok   students cannot call the save and refund functions';
end $$;

rollback;
