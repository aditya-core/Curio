-- -- ===========================================================================
-- -- Curio · 003 · Plans (Free / Go / Pro) and daily usage limits
-- -- ===========================================================================
-- -- Safe to run more than once. Additive only.
-- --
-- -- Design rule: the APP must never be able to change its own plan or count.
-- -- Both tables are backend-only (service role). RLS is on with NO policies,
-- -- and anon/authenticated get no privileges at all.
-- --
-- -- No row in user_plans = Free plan (the default).
-- -- ===========================================================================

-- -- 1) Which plan each user is on -----------------------------------------------
-- create table if not exists public.user_plans (
--   user_id    uuid primary key references auth.users(id) on delete cascade,
--   plan       text not null default 'free' check (plan in ('free', 'go', 'pro')),
--   updated_at timestamptz not null default now()
-- );

-- -- 2) One row per answered question, used to count today's usage ---------------
-- create table if not exists public.usage_events (
--   id         bigint generated always as identity primary key,
--   user_id    uuid not null references auth.users(id) on delete cascade,
--   kind       text not null default 'chat',
--   created_at timestamptz not null default now()
-- );

-- create index if not exists usage_events_user_day_idx
--   on public.usage_events (user_id, created_at desc);

-- -- 3) Lock them down: backend only -------------------------------------------
-- alter table public.user_plans   enable row level security;
-- alter table public.usage_events enable row level security;

-- revoke all on public.user_plans   from anon, authenticated;
-- revoke all on public.usage_events from anon, authenticated;

-- -- The backend connects with the service_role key. Give it explicit access so
-- -- the plan tables work even if default privileges differ on this project.
-- grant select, insert, update, delete on public.user_plans   to service_role;
-- grant select, insert, update, delete on public.usage_events to service_role;
-- grant usage, select on sequence public.usage_events_id_seq  to service_role;

-- -- ---------------------------------------------------------------------------
-- -- Testing a plan by hand (Supabase → SQL Editor). Replace the UUID with your
-- -- user id from Authentication → Users. Paid plans are sold by the app store
-- -- later; until then this is how a plan is set.
-- --
-- --   insert into public.user_plans (user_id, plan)
-- --   values ('YOUR-USER-UUID', 'go')
-- --   on conflict (user_id) do update set plan = excluded.plan, updated_at = now();
-- -- ---------------------------------------------------------------------------




-- Curio: FIX plan + usage tables and backend permissions (safe to run again)

-- 1) Tables
create table if not exists public.user_plans (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  plan       text not null default 'free' check (plan in ('free', 'go', 'pro')),
  updated_at timestamptz not null default now()
);

create table if not exists public.usage_events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null default 'chat',
  created_at timestamptz not null default now()
);

create index if not exists usage_events_user_day_idx
  on public.usage_events (user_id, created_at desc);

-- 2) Locked from the app; open only to the backend
alter table public.user_plans   enable row level security;
alter table public.usage_events enable row level security;
revoke all on public.user_plans   from anon, authenticated;
revoke all on public.usage_events from anon, authenticated;

-- 3) Backend (service_role) access
grant usage on schema public to service_role;
grant select, insert, update, delete on public.user_plans   to service_role;
grant select, insert, update, delete on public.usage_events to service_role;
grant usage, select on sequence public.usage_events_id_seq  to service_role;

-- 4) Tell the API layer to reload its table list
notify pgrst, 'reload schema';

-- 5) CHECK: both should show TRUE
select
  has_table_privilege('service_role', 'public.user_plans',   'SELECT') as plans_readable,
  has_table_privilege('service_role', 'public.usage_events', 'INSERT') as usage_writable;