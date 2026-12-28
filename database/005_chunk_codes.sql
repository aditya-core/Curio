-- 005_chunk_codes.sql — chunk codes for NCERT chunks (run once in Supabase SQL Editor, after 001/schema).
-- Chunk code = chapter_number × 100 (chapter header) or + subtopic order (201, 202, …, up to +99).
-- The user never sees these codes; the backend and AI use them for retrieval and tracking.

alter table public.textbook_chunks add column if not exists chunk_code int;
alter table public.textbook_chunks add column if not exists subtopic_title text;
alter table public.textbook_chunks add column if not exists seq int;

-- One row per (book, subtopic, sequence). Loading the same chapter twice updates nothing new.
create unique index if not exists textbook_chunks_code_seq_uidx
  on public.textbook_chunks (document_id, chunk_code, seq);

create index if not exists textbook_chunks_code_idx
  on public.textbook_chunks (class_number, subject, chunk_code);
