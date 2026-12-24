-- Curio — Supabase schema (run once in Supabase SQL Editor)
-- Embedding model: gemini-embedding-001, outputDimensionality = 768
-- The vector(768) dimension MUST match the embedding model output exactly.

create extension if not exists vector with schema extensions;

-- ===========================================================================
-- 1. AUTH + PROFILES  (who the user is, and how they want to learn)
-- ===========================================================================
-- Supabase Auth already manages auth.users (Google identities land there).
-- public.profiles stores Curio-specific user data. A trigger creates the row
-- automatically on signup — the app can never "forget" to save a user.

create table if not exists public.profiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  email            text,
  full_name        text,
  avatar_url       text,
  class_level      int check (class_level between 8 and 12),
  learning_goal    text,        -- e.g. 'school-exams' | 'deep-understanding' | 'competitive' | 'helping-others'
  interests        text[],      -- e.g. {History, Geography}
  learning_style   text,        -- e.g. 'quick' | 'deep' | 'socratic'
  preferred_language text default 'English',
  onboarded        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- RLS: each user may only ever see/create/update their OWN profile row.
-- This is why the anon key in the mobile app is safe (see docs/AUTH-SETUP.md).
alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

-- RLS filters rows but does not grant table privileges. The mobile app uses
-- the authenticated role, so grant only the operations it needs; the policies
-- above still restrict every operation to the signed-in user's own row.
grant usage on schema public to authenticated;
grant select, insert, update on table public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- handle_new_user: runs INSIDE Postgres the moment a Google signup happens.
-- Saves name/email/avatar from Google into public.profiles automatically.
-- security definer = runs with elevated rights to insert on the user's behalf.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep updated_at fresh on profile edits.
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ===========================================================================
-- 2. NCERT KNOWLEDGE BASE  (what Curio knows)
-- ===========================================================================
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

-- ===========================================================================
-- 3. CONVERSATIONS / MESSAGES  (MVP-lite memory — separate from NCERT facts)
-- ===========================================================================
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

-- Lock down knowledge base + memory: only the backend (service_role key) touches them.
alter table public.textbook_chunks enable row level security;
alter table public.conversations  enable row level security;
alter table public.messages       enable row level security;
-- No public policies on these three = only service_role (backend) can read/write.
-- Mobile app reads/writes ONLY public.profiles, and ONLY the signed-in user's row.
