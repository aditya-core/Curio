# Curio — Progress Tracker

> Update this file after every phase. Each milestone must be **verified on the phone** before moving on.

## User setup (confirmed 2026-12-22)

- OS: Windows laptop, Node **not installed yet** → install Node LTS ≥22 first
- Phone: Physical Android available, Expo Go **not installed yet** → install from Play Store
- APIs: Gemini key ✅ + Supabase project ✅ (both ready)
- First slice: **Class 10 History — Nationalism in India** (Chapter 2)

## Decisions locked

| Decision | Choice | Why |
|---|---|---|
| Mobile | Expo SDK 58.1.4 + React Native 0.88.2 + TypeScript (`blank-typescript`) | No emulator needed; Expo Go on physical phone |
| Backend | Node + Express + TypeScript (`tsx` dev server) | Simple, debuggable, deployable anywhere |
| Chat model | `gemini-3.5-flash-lite` (via `GEMINI_CHAT_MODEL` env) | Current + cheap; `gemini-2.5-flash` deprecated Dec 2026 |
| Embedding model | `gemini-embedding-001`, 768-dim | GA model; `text-embedding-004` shut down Jan 2026 |
| Database | Supabase Postgres + pgvector, `vector(768)` | Managed, free tier, no local Docker |
| Retrieval | RPC `match_documents()`, top-4 chunks, cosine similarity | PostgREST can't do `<=>` directly |

## Milestones

- [x] **M1 — App on phone:** Expo app opens on Android phone showing clean chat UI. **VERIFIED on phone 2026-12-22 (typing, sending, chips all work).**
- [ ] **M2 — Gemini via backend:** Type a message → backend → Gemini → reply displayed. Keys verified absent from mobile code. (Code + Windows steps ready in `docs/SETUP-WINDOWS.md` Step 5 — user testing later)
- [x] **M2.5 — Auth + Onboarding:** Login screen first → Continue with Google → profile row created → 4 onboarding questions saved to `profiles` → answers personalise the backend. Login verified on phone (relay in `backend/src/index.ts`, dev-only until M7).
- [ ] **M2.6 — Real memory & honest profile:** Chats saved on the phone (survive app kill) and synced to the user's account when signed in (`database/002_chat_history.sql`, own-rows-only RLS). "Save chat history" really pauses saving. Profile shows only working controls; "Edit my answers" reopens onboarding (prefilled); custom instructions reach the backend as style-only preferences. ← **CODE DONE, needs: run `database/002_chat_history.sql` in Supabase, then phone test**

## Design system (2026-12-22, in place)

- Full ChatGPT/DeepSeek-class UI: drawer history + bottom tabs (Chat/Explore/Library/Profile), mode selector, streaming states, attachments, dark mode, Inter type scale, one accent.
- See `docs/DESIGN.md` for the complete spec (tokens, components, states, wired-vs-staged).
- [ ] **M2.7 — Plans + answers live:** Free (3 questions/day) · Go (60/day, recommended) · Pro (200/day), shown in Profile → Subscription with today's usage. Limits enforced on the backend only (`backend/src/services/plans.ts`); chat requires sign-in when Supabase is configured; usage recorded per answered question (IST day). Class level removed from Personalization. `/health` now reports AI + account configuration (no secrets). ← **CODE DONE, needs: run `database/003_plans_and_usage.sql` in Supabase, then phone test. Paid plans are set by hand until store billing (M7).**
- [ ] **M2.8 — Progress, sessions & Explore:** Profile moved behind the hamburger (profile name / gear). Last tab is now **Progress**: today's ring, streak with rest days, 4-week heatmap, 7-day trend, subjects, topics. Chat sessions are timed (5-min idle cut-off) and classified into subject + topic by Gemini. A topic reaching 2+ hours is published to **Explore**; popular topics (2+ learners in 30 days) and admin picks are shown. `database/004_progress_and_explore.sql` must be run in Supabase. Voice sessions: schema ready, voice input not built yet. ← **CODE DONE, needs: run 004 SQL, phone test**
- [ ] **M3 — Grounded RAG:** Class 10 History ingested; answers cite real passages; source cards show Class · Subject · Chapter · Pages.
- [ ] **M4 — Conversation:** Follow-ups ("Why did they do that?") understood via query rewriting + history window.
- [ ] **M5 — Boundaries:** Off-topic redirect + insufficient-context abstention working.
- [ ] **M6 — Test set:** ~15 questions (textbook / follow-up / off-topic / unanswerable) with expected behaviour; fix critical failures.
- [ ] **M7 — Standalone build:** EAS cloud build → installable APK on phone (no Expo Go needed).

## First textbook slice

- [x] Chosen: **Class 10 History — Nationalism in India**
- [ ] PDF obtained from ncert.nic.in (official, legally accessible) → place in `ingestion/pdfs/`
- [ ] Ingestion run verified in Supabase

## Session log

| Date | What was done | Verified? |
|---|---|---|
| 2026-12-22 | Repo foundation: README, ARCHITECTURE, SETUP, schema, env templates | Docs only |
| 2026-12-22 | Phase 1 scaffold: Expo mobile app (chat UI) + backend stub (`/health`, `/api/chat`) | Typecheck ✅, backend curl ✅, phone test pending |
| 2026-12-22 | **M1 verified on physical phone** (UI, chips, send, mock reply) | ✅ Phone |
| 2026-12-26 | M2.8 code: profile→hamburger, Progress tab, session timing + topic classification, 2h publish to Explore, popular topics, streak with rest days (unit-tested) | backend tsc ✅, mobile tsc ✅, expo export android ✅, SQL parses ✅, streak tests ✅, auth fail-closed ✅; phone test pending |
| 2026-12-24 | M2.7 code: plans catalogue + daily limits (backend-enforced), usage ledger, sign-in required when Supabase configured, plan cards in Profile, class level removed from Personalization | mobile tsc ✅, backend tsc ✅, expo export android ✅, SQL parses ✅, IST day-boundary tests ✅, auth fail-closed curl ✅; live Gemini + phone test pending |
| 2026-12-22 | M2.6 code: chat persistence (device + account sync), owner-only chat RLS/GRANTs (002), honest Profile screen, editable onboarding, custom instructions → backend, temp login diagnostics removed | mobile tsc ✅, backend tsc ✅, expo export android ✅, SQL parses ✅, backend validation curl ✅; phone test pending |
| 2026-12-22 | M2 code: Gemini service + chat route with history mapping, config-driven model, missing-key guard | Typecheck ✅, curl error paths ✅, real Gemini reply pending user key |
| 2026-12-22 | **Full UI/UX design system + all screens** (drawer history, tabs, mode selector, streaming/stop, attachments, dark mode, Inter, source cards) per design brief | Typecheck ✅, Android bundle ✅ (`expo export`) |
| 2026-12-22 | **Auth system:** login gate (login → onboarding → app), Google OAuth via Supabase, `profiles` table + auto-save trigger + RLS, 4-step onboarding, backend JWT-verified personalisation, demo mode | Typecheck + bundle pending verification below |
| 2026-12-24 | **OAuth phone login fixed with PKCE login relay** (backend `/auth/return` + `/auth/last-code`; no deep links — works in any environment). Root cause: installed app on device could not receive `curio://`/`exp://` redirects at all. Relay routes smoke-tested end-to-end; merged user's laptop npm state (expo ~58.1.5, expo-constants) | Typecheck ✅ (mobile+backend), relay curl cycle ✅, full Android bundle ✅, phone verification pending |
