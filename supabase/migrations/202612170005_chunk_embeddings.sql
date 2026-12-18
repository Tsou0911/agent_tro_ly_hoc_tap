-- P1-01: hybrid search. pgvector column on material_chunks, nearest-chunk RPC (RLS applies) and a server-only writer.
-- Idempotent: safe to run more than once on an existing project.
begin;

create extension if not exists vector with schema extensions;
alter table public.material_chunks
  add column if not exists embedding extensions.vector(768),
  add column if not exists embedding_model text;

-- Nearest chunks by cosine similarity (P1-01). security invoker: material_chunks RLS still decides what the caller sees.
-- A later migration changes the returned columns, so a re-run must drop first.
drop function if exists public.match_chunks(uuid, text, text, integer);
create function public.match_chunks(p_group_id uuid, p_embedding text, p_model text, p_limit integer default 8)
returns table (id uuid, material_id uuid, chunk_index integer, content text, similarity double precision)
language sql stable security invoker set search_path = '' as $$
  select c.id, c.material_id, c.chunk_index, c.content,
    1 - (c.embedding operator(extensions.<=>) p_embedding::extensions.vector(768))
  from public.material_chunks c
  where c.group_id = p_group_id and c.embedding_model = p_model and c.embedding is not null
  order by c.embedding operator(extensions.<=>) p_embedding::extensions.vector(768)
  limit least(greatest(coalesce(p_limit, 8), 1), 20);
$$;

-- Stores one embedding per chunk (element i → chunk_index i). Server only, after save_material.
create or replace function public.save_chunk_embeddings(p_material_id uuid, p_model text, p_embeddings text[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  updated integer;
begin
  update public.material_chunks c
  set embedding = p_embeddings[c.chunk_index]::extensions.vector(768), embedding_model = p_model
  where c.material_id = p_material_id and c.chunk_index <= coalesce(array_length(p_embeddings, 1), 0);
  get diagnostics updated = row_count;
  return updated;
end;
$$;

revoke all on function public.match_chunks(uuid, text, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.match_chunks(uuid, text, text, integer) to authenticated;
revoke all on function public.save_chunk_embeddings(uuid, text, text[]) from public, anon, authenticated, service_role;
grant execute on function public.save_chunk_embeddings(uuid, text, text[]) to service_role;

commit;
