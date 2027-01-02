-- Audit 2026-12-28: one account cannot fill the database with autosaves, material text, reflections or refusals. Rolled back.
begin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-00000000e10a', 'wl-teacher@example.test', '{"role":"teacher"}'),
  ('00000000-0000-4000-8000-00000000e10b', 'wl-student@example.test', '{"role":"student"}');
insert into public.groups (id, teacher_id, name)
select ('00000000-0000-4000-8000-00000000e2' || lpad(i::text, 2, '0'))::uuid, '00000000-0000-4000-8000-00000000e10a', 'WL' || i from generate_series(1, 21) i;
insert into public.memberships (group_id, student_id)
select id, '00000000-0000-4000-8000-00000000e10b' from public.groups where teacher_id = '00000000-0000-4000-8000-00000000e10a';
insert into public.tests (id, group_id, creator_id, title, due_date, is_published) values
  ('00000000-0000-4000-8000-00000000e301', '00000000-0000-4000-8000-00000000e201', '00000000-0000-4000-8000-00000000e10a', 'T', now() + interval '14 days', true);
insert into public.test_questions (id, test_id, order_index, question_type, prompt, options, correct_answer, points)
select ('00000000-0000-4000-8000-00000000e4' || lpad(i::text, 2, '0'))::uuid, '00000000-0000-4000-8000-00000000e301', i, 'short_answer', 'Q', '[]', 'a', 1 from generate_series(1, 40) i;
insert into storage.objects (bucket_id, name)
select 'materials', '00000000-0000-4000-8000-00000000e201/' || i || '.txt' from generate_series(1, 6) i;

do $$
begin
  insert into public.practice_sessions (id, group_id, student_id, mode, topic, input_summary)
  select gen_random_uuid(), '00000000-0000-4000-8000-00000000e201', '00000000-0000-4000-8000-00000000e10b', 'reading', 't', 's' from generate_series(1, 101);
  raise exception 'FAIL 101 practice sessions in one day';
exception when raise_exception then
  if sqlerrm not like 'Bạn đã tạo 100%' then raise; end if;
  raise notice 'ok   practice sessions are limited per day';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000e10b","role":"authenticated"}';
do $$
declare sid uuid := (public.start_exam('00000000-0000-4000-8000-00000000e301', 'web')).id;
  q text := '00000000-0000-4000-8000-00000000e4'; saved integer := 0;
begin
  begin
    perform public.save_exam_answers(sid, (select jsonb_object_agg(q || lpad(i::text, 2, '0'), repeat('đ', 5500)) from generate_series(1, 40) i));
    raise exception 'FAIL a 440000 byte draft was saved';
  exception when raise_exception then if sqlerrm not like 'Bài làm quá dài%' then raise; end if;
  end;
  begin
    loop
      perform public.save_exam_answers(sid, jsonb_build_object(q || '01', saved::text));
      saved := saved + 1;
      if saved > 1000 then raise exception 'FAIL autosaves are not limited'; end if;
    end loop;
  exception when raise_exception then if sqlerrm not like 'Bạn lưu bài quá nhanh%' then raise; end if;
  end;
  if saved < 60 then raise exception 'FAIL only % autosaves allowed', saved; end if;
  raise notice 'ok   autosave size and rate are limited';

  for i in 1..60 loop perform public.record_consent('exam_telemetry', false, 'v' || i); end loop;
  if (select count(*) from public.consents) > 1 then raise exception 'FAIL refusals under new versions add rows'; end if;
  perform pg_sleep(0.005); -- PGlite's clock ticks in milliseconds and the newest row decides
  perform public.record_consent('exam_telemetry', true, 'v1');
  perform pg_sleep(0.005);
  perform public.record_consent('exam_telemetry', false, 'v1');
  if (select granted from public.consents order by created_at desc, id desc limit 1) then raise exception 'FAIL withdrawal not recorded'; end if;
  raise notice 'ok   repeated refusals add one row, a withdrawal is still kept';

  begin
    insert into public.weekly_reflections (group_id, student_id, week_start)
    select g.group_id, g.student_id, date_trunc('week', current_date)::date from public.memberships g;
    raise exception 'FAIL 21 reflections in one day';
  exception when raise_exception then if sqlerrm not like 'Bạn đã tạo 20%' then raise; end if;
  end;
  raise notice 'ok   weekly reflections are limited per day';
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000e10a","role":"authenticated"}';
do $$
declare g text := '00000000-0000-4000-8000-00000000e201'; kept integer;
begin
  begin
    perform public.save_material(g::uuid, 'm', g || '/1.txt', 'txt', array_fill('x'::text, array[20001]));
    raise exception 'FAIL 20001 one-character chunks';
  exception when raise_exception then if sqlerrm not like 'Tài liệu của bạn đã chứa%' then raise; end if;
  end;
  for i in 1..5 loop perform public.save_material(g::uuid, 'm', g || '/' || i || '.txt', 'txt', array_fill(repeat('x', 4000), array[500])); end loop;
  begin
    perform public.save_material(g::uuid, 'm', g || '/6.txt', 'txt', array['x']);
    raise exception 'FAIL more than 10 million characters';
  exception when raise_exception then if sqlerrm not like 'Tài liệu của bạn đã chứa%' then raise; end if;
  end;
  perform set_config('storage.allow_delete_query', 'true', true); -- what the Storage API sets before it deletes
  delete from storage.objects where bucket_id = 'materials'; -- destructive: ok (test data, rolled back)
  select count(*) into kept from storage.objects where bucket_id = 'materials';
  if kept <> 6 then raise exception 'FAIL a teacher deleted material files directly: % left', kept; end if;
  raise notice 'ok   material text is limited and only the server deletes files';
end $$;

rollback;
