-- ===========================================================================
-- Curio · 004 · Study progress, sessions, and Explore topics
-- Safe to run more than once. Additive only.
-- All writes/reads of progress go through the backend (service_role).
-- ===========================================================================

-- One row per study session (a chat or, later, a voice session)
create table if not exists public.study_sessions (
  id               bigint generated always as identity primary key,
  user_id          uuid not null references auth.users(id) on delete cascade,
  kind             text not null default 'chat' check (kind in ('chat', 'voice')),
  conversation_id  text,
  subject          text not null default 'Other',
  topic            text not null,
  duration_seconds integer not null check (duration_seconds >= 0),
  started_at       timestamptz not null default now()
);
create index if not exists study_sessions_user_idx on public.study_sessions (user_id, started_at desc);
create index if not exists study_sessions_topic_idx on public.study_sessions (subject, topic, started_at desc);

-- Minutes per user per IST day (pre-calculated so the dashboard stays fast)
create table if not exists public.daily_study (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null,
  seconds integer not null default 0,
  primary key (user_id, day)
);

-- Running total per user per topic; crossing 2 hours publishes the topic
create table if not exists public.topic_totals (
  user_id      uuid not null references auth.users(id) on delete cascade,
  subject      text not null,
  topic        text not null,
  seconds      integer not null default 0,
  published_at timestamptz,
  primary key (user_id, subject, topic)
);

-- Topics shown on Explore. source = 'auto' (2h rule) or 'admin' (curated by you)
create table if not exists public.explore_topics (
  id           bigint generated always as identity primary key,
  subject      text not null,
  topic        text not null,
  source       text not null default 'auto' check (source in ('auto', 'admin')),
  note         text,
  published_at timestamptz not null default now(),
  unique (subject, topic)
);

-- Locks: only the backend writes/reads progress. Explore is readable by signed-in users.
alter table public.study_sessions enable row level security;
alter table public.daily_study    enable row level security;
alter table public.topic_totals   enable row level security;
alter table public.explore_topics enable row level security;

revoke all on public.study_sessions from anon, authenticated;
revoke all on public.daily_study    from anon, authenticated;
revoke all on public.topic_totals   from anon, authenticated;
revoke all on public.explore_topics from anon, authenticated;

grant select, insert, update, delete on public.study_sessions to service_role;
grant select, insert, update, delete on public.daily_study    to service_role;
grant select, insert, update, delete on public.topic_totals   to service_role;
grant select, insert, update, delete on public.explore_topics to service_role;
grant usage, select on sequence public.study_sessions_id_seq  to service_role;
grant usage, select on sequence public.explore_topics_id_seq  to service_role;

grant select on public.explore_topics to authenticated;
drop policy if exists "explore_topics_read" on public.explore_topics;
create policy "explore_topics_read" on public.explore_topics
  for select to authenticated using (true);

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Admin: pin a topic on Explore (run in SQL Editor, change the text):
--   insert into public.explore_topics (subject, topic, source, note)
--   values ('History', 'Nationalism in India', 'admin', 'Start here for Class 10')
--   on conflict (subject, topic) do update set source = 'admin', note = excluded.note;
-- ---------------------------------------------------------------------------
