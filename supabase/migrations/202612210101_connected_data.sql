-- S2-01: connected data layer (student annotations, class concepts and links) + student_class_overview. Idempotent.
begin;

-- Highlights, notes and the pinned AI explanation of one student on one material. Written only by the server
-- (/api/annotations, service_role) after auth + membership + material_visible + exam-lock checks (rules 2, 12, 14).
create table if not exists public.student_annotations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  material_id uuid not null,
  chunk_index integer,
  page integer constraint student_annotations_page_check check (page is null or page > 0),
  -- 'text': {"part":0,"start":120,"end":165}; 'pdf': {"page":3,"rects":[[x,y,w,h]],"prefix":"…","suffix":"…"}
  anchor_kind text not null constraint student_annotations_anchor_kind_check check (anchor_kind in ('text', 'pdf')),
  anchor jsonb not null constraint student_annotations_anchor_check
    check (jsonb_typeof(anchor) = 'object' and octet_length(anchor::text) <= 4000),
  quote text not null constraint student_annotations_quote_check check (btrim(quote) <> '' and char_length(quote) <= 500),
  color text not null default 'yellow' constraint student_annotations_color_check check (color in ('yellow', 'green', 'blue', 'pink')),
  note text not null default '' constraint student_annotations_note_check check (char_length(note) <= 2000),
  -- The thread lives in mewmew_messages (context_key = 'ann:' || id); this copy reopens it at 0 tokens after 30 days.
  last_ai_summary text constraint student_annotations_summary_check
    check (last_ai_summary is null or char_length(last_ai_summary) <= 2000),
  last_ai_citations jsonb not null default '[]' constraint student_annotations_citations_check
    check (jsonb_typeof(last_ai_citations) = 'array' and octet_length(last_ai_citations::text) <= 4000),
  ai_asked_count integer not null default 0 constraint student_annotations_ai_asked_check check (ai_asked_count >= 0),
  -- Id made on the device: a one-time upload of localStorage highlights (M9-03) never creates duplicates.
  client_key text constraint student_annotations_client_key_check check (client_key is null or char_length(client_key) between 1 and 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint student_annotations_client_key unique (student_id, material_id, client_key),
  constraint student_annotations_material_fkey foreign key (material_id, group_id)
    references public.materials(id, group_id) on delete cascade,
  constraint student_annotations_chunk_fkey foreign key (material_id, chunk_index)
    references public.material_chunks(material_id, chunk_index) on delete set null (chunk_index)
);

-- Concepts of a class (vocab, grammar, skill, topic) and their edges to chunks, hints, questions and annotations.
-- Both written only by the server, by code (0 tokens).
create table if not exists public.knowledge_concepts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  slug text not null constraint knowledge_concepts_slug_check check (btrim(slug) <> '' and char_length(slug) <= 120),
  label text not null constraint knowledge_concepts_label_check check (btrim(label) <> '' and char_length(label) <= 160),
  kind text not null default 'topic' constraint knowledge_concepts_kind_check check (kind in ('vocab', 'grammar', 'skill', 'topic')),
  short_explain text constraint knowledge_concepts_explain_check check (short_explain is null or char_length(short_explain) <= 600),
  created_at timestamptz not null default now(),
  constraint knowledge_concepts_group_slug_key unique (group_id, slug),
  constraint knowledge_concepts_id_group_key unique (id, group_id)
);

create table if not exists public.concept_links (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  concept_id uuid not null,
  target_kind text not null constraint concept_links_target_kind_check check (target_kind in ('chunk', 'hint', 'question', 'annotation')),
  target_id uuid not null,
  source text not null default 'auto' constraint concept_links_source_check check (source in ('teacher', 'practice_set', 'auto', 'student')),
  weight real not null default 1.0 constraint concept_links_weight_check check (weight > 0 and weight <= 5.0),
  created_at timestamptz not null default now(),
  constraint concept_links_target_key unique (concept_id, target_kind, target_id),
  constraint concept_links_concept_fkey foreign key (concept_id, group_id)
    references public.knowledge_concepts(id, group_id) on delete cascade
);

create index if not exists student_annotations_student_mat_idx
  on public.student_annotations (student_id, material_id, created_at desc);
create index if not exists student_annotations_heatmap_idx
  on public.student_annotations (group_id, material_id, chunk_index);
create index if not exists concept_links_target_idx on public.concept_links (group_id, target_kind, target_id);
create index if not exists concept_links_concept_idx on public.concept_links (group_id, concept_id, target_kind);

-- D6 backstop for the route cap: at most 100 annotations per student and material (serialized, after-row for batch inserts).
create or replace function learning_private.limit_annotations() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('ann:' || new.student_id::text || ':' || new.material_id::text, 0));
  if (select count(*) from public.student_annotations a
      where a.student_id = new.student_id and a.material_id = new.material_id) > 100 then
    raise exception 'annotation_limit' using errcode = '23514', hint = 'At most 100 annotations per student and material.';
  end if;
  return new;
end;
$$;
revoke all on function learning_private.limit_annotations() from public, anon, authenticated, service_role, supabase_auth_admin;

drop trigger if exists limit_annotations on public.student_annotations;
create trigger limit_annotations
after insert or update of student_id, material_id on public.student_annotations
for each row execute function learning_private.limit_annotations();

create or replace function learning_private.question_review_open(p_question_id uuid, p_group_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.test_questions q
    join public.tests t on t.id = q.test_id
    join public.test_attempts a on a.test_id = t.id
    where q.id = p_question_id and t.group_id = p_group_id
      and a.student_id = (select auth.uid()) and learning_private.is_group_student(p_group_id)
      and a.status = 'graded' and t.due_date is not null and t.due_date <= now()
  );
$$;
revoke all on function learning_private.question_review_open(uuid, uuid) from public, anon, authenticated, service_role, supabase_auth_admin;
grant execute on function learning_private.question_review_open(uuid, uuid) to authenticated;

-- Dashboard of the calling student: one row per active class with deadline and "new" counts (rule 6: plain SQL).
-- security definer only to read the teacher's name; every row is scoped to auth.uid()'s active memberships and repeats
-- the read rules of tests (published), test_attempts (own), materials (material_visible) and escalations (own).
-- shortcut: tests have no published_at, so "new" uses created_at.
create or replace function public.student_class_overview()
returns table (
  group_id uuid, name text, language text, teacher_name text,
  due_soon_count integer, missing_count integer, new_tests_count integer, new_materials_count integer,
  next_deadline_at timestamptz, next_deadline_title text, next_deadline_kind text, unread_escalations_count integer
)
language sql stable security definer set search_path = '' as $$
  with my_groups as (
    select g.id, g.name, g.language, g.teacher_id
    from public.memberships m
    join public.groups g on g.id = m.group_id
    join public.profiles p on p.id = m.student_id
    where m.student_id = (select auth.uid()) and m.status = 'active' and p.role = 'student'
  ),
  open_tests as (
    select t.group_id, t.title, t.due_date, t.created_at
    from public.tests t join my_groups mg on mg.id = t.group_id
    where t.is_published
      and not exists (select 1 from public.test_attempts a where a.test_id = t.id and a.student_id = (select auth.uid()))
  ),
  open_aims as (
    select a.group_id, a.title, ((cp.period_end + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh') as deadline
    from (
      select a.id, a.group_id, a.title
      from public.aims a join my_groups mg on mg.id = a.group_id
      where (now() at time zone 'Asia/Ho_Chi_Minh')::date between a.start_date and a.end_date
    ) a
    cross join lateral learning_private.aim_current_period(a.id) cp
    cross join lateral learning_private.calculate_window_progress(a.id, (select auth.uid()), cp.period_start, cp.period_end) pr
    where ((cp.period_end + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh') > now()
      and coalesce(pr.percent, 0) < 100
  ),
  deadlines as (
    select ot.group_id, ot.due_date as at, ot.title, 'test'::text as kind from open_tests ot where ot.due_date > now()
    union all
    select oa.group_id, oa.deadline, oa.title, 'aim'::text from open_aims oa
  )
  select mg.id, mg.name, mg.language, tp.full_name,
    ((select count(*) from open_tests ot where ot.group_id = mg.id
        and ot.due_date > now() and ot.due_date <= now() + interval '48 hours')
      + (select count(*) from open_aims oa where oa.group_id = mg.id and oa.deadline <= now() + interval '48 hours'))::integer,
    (select count(*) from open_tests ot where ot.group_id = mg.id and ot.due_date <= now())::integer,
    (select count(*) from open_tests ot where ot.group_id = mg.id
        and ot.created_at > now() - interval '7 days' and (ot.due_date is null or ot.due_date > now()))::integer,
    (select count(*) from public.materials mt where mt.group_id = mg.id
        and coalesce(mt.release_at, mt.created_at) > now() - interval '7 days'
        and public.material_visible(mt.id)
        and not exists (select 1 from public.material_completions c where c.material_id = mt.id and c.student_id = (select auth.uid())))::integer,
    nd.at, nd.title, nd.kind,
    (select count(*) from public.escalations e where e.group_id = mg.id and e.student_id = (select auth.uid())
        and e.status = 'answered' and e.answered_at > now() - interval '7 days')::integer
  from my_groups mg
  left join public.profiles tp on tp.id = mg.teacher_id
  left join lateral (select d.at, d.title, d.kind from deadlines d where d.group_id = mg.id order by d.at limit 1) nd on true
  order by mg.name;
$$;

alter table public.student_annotations enable row level security;
alter table public.knowledge_concepts enable row level security;
alter table public.concept_links enable row level security;
revoke all on public.student_annotations, public.knowledge_concepts, public.concept_links from public, anon, authenticated, service_role;
grant select on public.student_annotations, public.knowledge_concepts, public.concept_links to authenticated;
grant select, insert, update, delete on public.student_annotations, public.knowledge_concepts, public.concept_links to service_role;
revoke all on function public.student_class_overview() from public, anon, authenticated, service_role;
grant execute on function public.student_class_overview() to authenticated;

-- Only the student's own rows of released material, never during an exam. Teachers read none (heatmap goes via an RPC).
drop policy if exists student_annotations_own on public.student_annotations;
create policy student_annotations_own on public.student_annotations for select to authenticated
using (
  student_id = (select auth.uid()) and learning_private.is_group_student(group_id)
  and not (select public.active_test_lock()) and public.material_visible(material_id)
);

drop policy if exists knowledge_concepts_read on public.knowledge_concepts;
create policy knowledge_concepts_read on public.knowledge_concepts for select to authenticated
using (
  learning_private.is_group_teacher(group_id)
  or (learning_private.is_group_student(group_id) and not (select public.active_test_lock()))
);

-- A student sees an edge only when they can see its target (the subqueries run under the target table's RLS).
-- Teachers see every edge of their class except those to students' annotations.
drop policy if exists concept_links_read on public.concept_links;
create policy concept_links_read on public.concept_links for select to authenticated
using (
  (learning_private.is_group_teacher(group_id) and target_kind <> 'annotation')
  or (learning_private.is_group_student(group_id) and not (select public.active_test_lock()) and (
    (target_kind = 'chunk' and exists (
      select 1 from public.material_chunks c where c.id = concept_links.target_id and c.group_id = concept_links.group_id))
    or (target_kind = 'hint' and exists (
      select 1 from public.lesson_hints h where h.id = concept_links.target_id and h.group_id = concept_links.group_id))
    or (target_kind = 'question' and learning_private.question_review_open(target_id, concept_links.group_id))
    or (target_kind = 'annotation' and exists (
      select 1 from public.student_annotations a where a.id = concept_links.target_id and a.group_id = concept_links.group_id))
  ))
);

commit;
