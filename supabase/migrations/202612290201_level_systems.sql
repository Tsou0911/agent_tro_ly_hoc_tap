-- Idempotent: safe to run more than once on an existing project.
-- S2-16: Japanese and Korean practice content keeps the levels of its own exam (JLPT, TOPIK). Only widens three checks.
-- To go back: archive the JLPT and TOPIK rows and keep these checks; the old checks refuse such rows, archived ones too.
begin;

alter table public.knowledge_items drop constraint if exists knowledge_items_level_system_check;
alter table public.knowledge_items add constraint knowledge_items_level_system_check check (level_system in ('CEFR', 'HSK', 'JLPT', 'TOPIK'));

alter table public.exercise_sets drop constraint if exists exercise_sets_level_system_check;
alter table public.exercise_sets add constraint exercise_sets_level_system_check check (level_system in ('CEFR', 'HSK', 'JLPT', 'TOPIK'));

alter table public.questions drop constraint if exists questions_level_system_check;
alter table public.questions add constraint questions_level_system_check check (level_system in ('CEFR', 'HSK', 'JLPT', 'TOPIK'));

commit;
