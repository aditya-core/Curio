-- 007_textbook_grants.sql — run in the Supabase SQL Editor (after 005 and 006).
-- The NCERT loader writes textbook_chunks with the service role. Without these grants Supabase
-- refuses the write with "permission denied" (error 42501). RLS stays on; only the backend can write.
grant select, insert, update, delete on table public.textbook_chunks to service_role;
grant usage, select on sequence public.textbook_chunks_id_seq to service_role;
