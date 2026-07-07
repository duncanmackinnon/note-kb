-- Voyage 4 supports 256, 512, 1024, or 2048 dimensions. The application uses
-- 1024 so retrieval quality and storage cost remain balanced.

do $$
begin
  if exists (select 1 from public.embeddings) then
    raise exception
      'Cannot change embeddings to vector(1024) while rows exist. Re-embed or clear existing development embeddings first.';
  end if;
end
$$;

drop function if exists public.hybrid_search_chunks(uuid, uuid, text, vector, integer);
drop index if exists public.embeddings_cosine_idx;

alter table public.embeddings
  alter column embedding type vector(1024);

alter table public.embeddings
  drop constraint if exists embeddings_dimensions_check;

alter table public.embeddings
  add constraint embeddings_dimensions_check check (dimensions = 1024);

create index embeddings_cosine_idx
  on public.embeddings using hnsw (embedding vector_cosine_ops);

create function public.hybrid_search_chunks(
  target_workspace_id uuid,
  target_course_id uuid,
  query_text text,
  query_embedding vector(1024),
  match_count integer default 20
)
returns table (
  chunk_id uuid,
  content text,
  lexical_rank real,
  semantic_rank real
)
language sql
stable
security definer
set search_path = public
as $$
  with allowed as (
    select 1
    where auth.role() = 'service_role'
       or public.has_workspace_access(target_workspace_id)
  ),
  lexical as (
    select
      sc.id,
      row_number() over (
        order by ts_rank_cd(sc.search_vector, websearch_to_tsquery('english', query_text)) desc
      )::real as rank
    from public.source_chunks sc, allowed
    where sc.workspace_id = target_workspace_id
      and sc.course_id = target_course_id
      and sc.search_vector @@ websearch_to_tsquery('english', query_text)
    limit match_count * 3
  ),
  semantic as (
    select
      sc.id,
      row_number() over (order by e.embedding <=> query_embedding)::real as rank
    from public.source_chunks sc
    join public.embeddings e on e.source_chunk_id = sc.id
    cross join allowed
    where sc.workspace_id = target_workspace_id
      and sc.course_id = target_course_id
    limit match_count * 3
  )
  select
    sc.id,
    sc.content,
    coalesce(l.rank, 100000)::real,
    coalesce(s.rank, 100000)::real
  from public.source_chunks sc
  left join lexical l on l.id = sc.id
  left join semantic s on s.id = sc.id
  cross join allowed
  where sc.workspace_id = target_workspace_id
    and sc.course_id = target_course_id
    and (l.id is not null or s.id is not null)
  order by (
    1.0 / (60 + coalesce(l.rank, 100000)) +
    1.0 / (60 + coalesce(s.rank, 100000))
  ) desc
  limit match_count;
$$;

revoke all on function public.hybrid_search_chunks(uuid, uuid, text, vector, integer)
from public;
grant execute on function public.hybrid_search_chunks(uuid, uuid, text, vector, integer)
to authenticated, service_role;
