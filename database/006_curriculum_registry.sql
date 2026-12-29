-- 006_curriculum_registry.sql — run AFTER 005_chunk_codes.sql, in the Supabase SQL Editor.
-- Chunk numbers are unique across the whole library:
--   * each book owns a range of blocks (block = 100 numbers)
--   * each chapter owns exactly one block, forever (chunk_block is unique)
--   * chunk_code + seq is unique across all books, classes and subjects

-- chunk codes can exceed the int range once several books are loaded
alter table public.textbook_chunks alter column chunk_code type bigint;

-- Replace the per-book uniqueness from 005 with a global one.
drop index if exists public.textbook_chunks_code_seq_uidx;
create unique index if not exists textbook_chunks_code_seq_global_uidx
  on public.textbook_chunks (chunk_code, seq);

create table if not exists public.curriculum_books (
  book_key     text primary key,
  class_number int  not null,
  subject      text not null,
  title        text not null,
  block_start  int  not null check (block_start >= 1),
  block_end    int  not null check (block_end >= block_start),
  created_at   timestamptz not null default now()
);

create table if not exists public.curriculum_chapters (
  book_key       text not null references public.curriculum_books (book_key) on delete cascade,
  chapter_number int  not null check (chapter_number >= 1),
  chapter_title  text not null,
  chunk_block    int  not null unique,   -- one block per chapter, never reused
  primary key (book_key, chapter_number)
);

create table if not exists public.curriculum_topics (
  chunk_code     bigint primary key,     -- chunk_block × 100 + order
  book_key       text not null references public.curriculum_books (book_key) on delete cascade,
  chapter_number int  not null,
  subtopic_title text not null,
  subtopic_order int  not null check (subtopic_order between 0 and 99)
);

-- Backend-only tables: RLS on with no policies, and explicit grants for the service role.
alter table public.curriculum_books enable row level security;
alter table public.curriculum_chapters enable row level security;
alter table public.curriculum_topics enable row level security;

grant select, insert, update, delete on table public.curriculum_books to service_role;
grant select, insert, update, delete on table public.curriculum_chapters to service_role;
grant select, insert, update, delete on table public.curriculum_topics to service_role;
