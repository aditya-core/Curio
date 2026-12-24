-- ===========================================================================
-- Curio · 002 · Chat history that belongs to the signed-in user
-- ===========================================================================
-- Safe to run more than once. Non-destructive: it only ADDS columns and
-- replaces policies. Run this whole file once in Supabase → SQL Editor.
--
-- Why this exists: the original conversations/messages tables had no owner
-- column, so chats could not belong to a profile. This adds the owner, a
-- title, sync-friendly ids, and "own rows only" policies.
-- Two locks apply (learned the hard way on profiles): RLS policies decide
-- WHICH rows; GRANTs decide WHETHER the table is reachable at all.
-- ===========================================================================

-- 1) Conversations: owner + display fields -----------------------------------
alter table public.conversations
  add column if not exists user_id    uuid references auth.users(id) on delete cascade,
  add column if not exists title      text not null default 'New chat',
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists pinned     boolean not null default false,
  add column if not exists archived   boolean not null default false;

create index if not exists conversations_user_idx
  on public.conversations (user_id, updated_at desc);

-- 2) Messages: client id (for idempotent sync) + sources + UI state ----------
alter table public.messages
  add column if not exists client_id uuid,
  add column if not exists sources   jsonb not null default '[]'::jsonb,
  add column if not exists stopped   boolean not null default false,
  add column if not exists liked     text check (liked in ('up', 'down'));

create unique index if not exists messages_client_id_key
  on public.messages (client_id);

-- 3) Row Level Security: a user sees and writes ONLY their own chats ---------
alter table public.conversations enable row level security;
alter table public.messages      enable row level security;

drop policy if exists "conversations_own" on public.conversations;
create policy "conversations_own" on public.conversations
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "messages_own" on public.messages;
create policy "messages_own" on public.messages
  for all to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id and c.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id and c.user_id = auth.uid()
    )
  );

-- 4) GRANTs: lock two — the table privilege (the second lock) ----------------
grant select, insert, update, delete on table public.conversations to authenticated;
grant select, insert, update, delete on table public.messages      to authenticated;
-- The textbook_chunks table stays backend-only (service_role) — no grant here.
