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

- [ ] **M1 — App on phone:** Expo app opens on Android phone showing clean chat UI (welcome message + suggested starters + input). No backend yet. ← **CODE READY, needs your Windows verification**
- [ ] **M2 — Gemini via backend:** Type a message → backend → Gemini → reply displayed. Keys verified absent from mobile code. (Backend stub `/api/chat` ready; Gemini wiring next)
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
| 2026-12-22 | Phase 1 scaffold: Expo mobile app (chat UI) + backend stub (`/health`, `/api/chat`) | Typecheck ✅, backend curl ✅, **phone test pending** |
