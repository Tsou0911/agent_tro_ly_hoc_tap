-- Idempotent: safe to run more than once on an existing project.
-- Removes the S2-01 tables and function: no code ever used them (owner decision 2026-12-28). It stops, changing nothing,
-- if one of the tables holds rows.
begin;

do $$
declare
  t text;
  filled boolean;
begin
  foreach t in array array['public.concept_links', 'public.student_annotations', 'public.knowledge_concepts'] loop
    if to_regclass(t) is not null then
      execute format('select exists (select 1 from %s)', t) into filled;
      if filled then
        raise exception '% holds rows; look at them before dropping it.', t;
      end if;
    end if;
  end loop;
end $$;

drop policy if exists concept_links_read on public.concept_links;
drop policy if exists knowledge_concepts_read on public.knowledge_concepts;
drop policy if exists student_annotations_own on public.student_annotations;
drop table if exists public.concept_links; -- destructive: ok (empty, checked above; owner decision 2026-12-28)
drop table if exists public.student_annotations; -- destructive: ok (empty, checked above; owner decision 2026-12-28)
drop table if exists public.knowledge_concepts; -- destructive: ok (empty, checked above; owner decision 2026-12-28)
drop function if exists public.student_class_overview();
drop function if exists learning_private.limit_annotations();
drop function if exists learning_private.question_review_open(uuid, uuid);

commit;
