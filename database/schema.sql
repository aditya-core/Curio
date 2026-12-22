-- Curio — Supabase schema (run in Supabase SQL Editor)
-- Embedding model: gemini-embedding-001, outputDimensionality = 768
-- The vector(768) dimension MUST match the embedding model output exactly.

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- textbook_chunks: one row per chunk of NCERT text + its embedding + metadata
-- ---------------------------------------------------------------------------
create table if not exists public.textbook_chunks (
  id            bigint generated always as identity primary key,
  document_id   text not null,          -- e.g. 'class10-history-nationalism'
  class_number  int  not null,          -- 8..12
  subject       text not null,          -- 'History' | 'Geography' | 'Political Science'
  book_title    text not null,
  chapter_number int,
  chapter_title text not null,
  page_start    int,
  page_end      int,
  content       text not null,
  embedding     extensions.vector(768),
  ingestion_version text not null default 'v1',
  created_at    timestamptz not null default now()
);

-- HNSW index for fast cosine similarity search
create index if not exists textbook_chunks_embedding_hnsw
  on public.textbook_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

-- Helpful filters for class/subject/chapter-scoped retrieval
create index if not exists textbook_chunks_meta_idx
  on public.textbook_chunks (class_number, subject, chapter_number);

-- ---------------------------------------------------------------------------
-- match_documents: similarity search RPC (PostgREST can't express <=> directly)
-- ---------------------------------------------------------------------------
create or replace function public.match_documents (
  query_embedding extensions.vector(768),
  match_threshold float default 0.0,
  match_count     int   default 4,
  filter_class    int   default null,
  filter_subject  text  default null
)
returns table (
  id            bigint,
  document_id   text,
  class_number  int,
  subject       text,
  book_title    text,
  chapter_number int,
  chapter_title text,
  page_start    int,
  page_end      int,
  content       text,
  similarity    float
)
language sql stable
set search_path = public, extensions
as $$
  select
    c.id,
    c.document_id,
    c.class_number,
    c.subject,
    c.book_title,
    c.chapter_number,
    c.chapter_title,
    c.page_start,
    c.page_end,
    c.content,
    1 - (c.embedding <=> query_embedding) as similarity
  from public.textbook_chunks c
  where c.embedding is not null
    and (filter_class is null or c.class_number = filter_class)
    and (filter_subject is null or c.subject = filter_subject)
    and 1 - (c.embedding <=> query_embedding) > match_threshold
  order by c.embedding <=> query_embedding asc
  limit least(match_count, 20);
$$;

-- ---------------------------------------------------------------------------
-- conversations / messages: optional MVP-lite memory (NOT textbook knowledge)
-- Keep conversation memory separate from the NCERT knowledge base.
-- ---------------------------------------------------------------------------
create table if not exists public.conversations (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  role            text not null check (role in ('user', 'assistant')),
  content         text not null,
  created_at      timestamptz not null default now()
);

-- Row Level Security: enable and lock down. Backend uses service_role (bypasses RLS).
alter table public.textbook_chunks enable row level security;
alter table public.conversations  enable row level security;
alter table public.messages       enable row level security;
-- No public policies = only service_role (backend) can read/write. Mobile app never touches DB directly.
