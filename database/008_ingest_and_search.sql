-- 008_ingest_and_search.sql — run in the Supabase SQL Editor after 005, 006, 007.
-- 1. Incremental ingestion: a fingerprint per chunk, so re-runs only embed what changed.
-- 2. Hybrid search: meaning (vector) + keywords (full text), merged with Reciprocal Rank Fusion.
-- 3. Locked down: only the backend (service_role) may run the search.

-- ---------------------------------------------------------------------------
-- 1. Ingestion columns
-- ---------------------------------------------------------------------------
alter table public.textbook_chunks add column if not exists content_hash text;
alter table public.textbook_chunks add column if not exists embed_model text;

-- ---------------------------------------------------------------------------
-- 2. Keyword index (full text). Generated from the subtopic title and the text.
-- ---------------------------------------------------------------------------
alter table public.textbook_chunks add column if not exists fts tsvector
  generated always as (to_tsvector('english', coalesce(subtopic_title, '') || ' ' || content)) stored;

create index if not exists textbook_chunks_fts_idx on public.textbook_chunks using gin (fts);

-- Filters used by the search function.
create index if not exists textbook_chunks_document_idx on public.textbook_chunks (document_id);

-- ---------------------------------------------------------------------------
-- 3. Hybrid search
--    * vector leg: nearest neighbours by cosine distance (HNSW index), top candidate_pool
--    * keyword leg: websearch_to_tsquery matches, ranked by ts_rank_cd, top candidate_pool
--    * fusion: RRF score = Σ 1 / (60 + rank). Simple, robust, no tuning needed.
--    Each leg runs in a LIMIT subquery, so the vector index is used (no full scan for ranks).
--    hnsw.ef_search = 100 keeps recall high when a book or chapter filter is applied.
-- ---------------------------------------------------------------------------
create or replace function public.search_curriculum(
  query_text      text,
  query_embedding extensions.vector(768),
  match_count     int   default 5,
  filter_book     text  default null,
  filter_chapter  int   default null,
  candidate_pool  int   default 40
)
returns table (
  chunk_id          bigint,
  document_id       text,
  class_number      int,
  subject           text,
  book_title        text,
  chapter_number    int,
  chapter_title     text,
  chunk_code        bigint,
  subtopic_title    text,
  seq               int,
  content           text,
  vector_similarity float,
  keyword_rank      float,
  score             float
)
language plpgsql
stable
set search_path = public, extensions
set hnsw.ef_search = 100
as $$
#variable_conflict use_column
declare
  pool int := least(greatest(coalesce(candidate_pool, 40), 1), 100);
  k    int := least(greatest(coalesce(match_count, 5), 1), 20);
  q    tsquery := websearch_to_tsquery('english', coalesce(query_text, ''));
begin
  return query
  with vec as (
    select s.id as cid,
           row_number() over (order by s.dist) as r,
           s.sim
    from (
      select c.id,
             c.embedding <=> query_embedding as dist,
             1 - (c.embedding <=> query_embedding) as sim
      from public.textbook_chunks c
      where c.embedding is not null
        and (filter_book is null or c.document_id = filter_book)
        and (filter_chapter is null or c.chapter_number = filter_chapter)
      order by c.embedding <=> query_embedding
      limit pool
    ) s
  ),
  kw as (
    select s.id as cid,
           row_number() over (order by s.rnk desc) as r,
           s.rnk
    from (
      select c.id, ts_rank_cd(c.fts, q) as rnk
      from public.textbook_chunks c
      where c.fts @@ q
        and (filter_book is null or c.document_id = filter_book)
        and (filter_chapter is null or c.chapter_number = filter_chapter)
      order by ts_rank_cd(c.fts, q) desc
      limit pool
    ) s
  ),
  fused as (
    select coalesce(v.cid, kw.cid) as cid,
           coalesce(1.0 / (60 + v.r), 0) + coalesce(1.0 / (60 + kw.r), 0) as rrf,
           v.sim as vsim,
           kw.rnk as krank
    from vec v
    full outer join kw on kw.cid = v.cid
  )
  select c.id, c.document_id, c.class_number, c.subject, c.book_title,
         c.chapter_number, c.chapter_title, c.chunk_code, c.subtopic_title, c.seq,
         c.content,
         f.vsim::float,
         f.krank::float,
         f.rrf::float
  from fused f
  join public.textbook_chunks c on c.id = f.cid
  order by f.rrf desc, c.id
  limit k;
end;
$$;

-- Functions are executable by PUBLIC by default. Close that, then allow only the backend.
revoke all on function public.search_curriculum(text, extensions.vector, int, text, int, int) from public, anon, authenticated;
grant execute on function public.search_curriculum(text, extensions.vector, int, text, int, int) to service_role;
