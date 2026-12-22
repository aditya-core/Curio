# Curio — NCERT Conversational Learning Companion

An Android app that turns NCERT textbooks (History, Geography, Political Science/Civics, Classes 8–12) into natural, curiosity-driven conversations — grounded in the actual textbook via **RAG** (Retrieval-Augmented Generation), not just a generic chatbot.

> **Knowledge before entertainment. Conversation before lectures. NCERT is the authority — the AI must never invent textbook facts.**

## How it works (one sentence)

User asks → backend embeds the question → Supabase pgvector finds the most relevant NCERT passages → Gemini answers *only* from those passages → app shows the answer + source card (Class · Subject · Chapter · Pages).

## Repo layout

```
Curio/
├── mobile/            # Expo + React Native + TypeScript Android app (Phase 1)
├── backend/           # Node.js + Express + TypeScript API (Phase 2–6)
├── ingestion/         # PDF → chunks → embeddings → Supabase script (Phase 4)
├── database/
│   └── schema.sql     # Supabase pgvector schema (768-dim, gemini-embedding-001)
├── docs/
│   ├── ARCHITECTURE.md
│   └── SETUP.md       # Exact laptop setup, step by step
├── PROGRESS.md        # Milestone tracker — update after every phase
└── .gitignore
```

## Quick start

See **[docs/SETUP.md](docs/SETUP.md)** for the exact commands. The order is deliberate:

1. **Milestone 1:** App opens on your phone showing a clean chat UI (Expo Go, no emulator).
2. **Milestone 2:** Typing a message gets a Gemini reply via the backend.
3. **Milestone 3:** Replies are grounded in retrieved NCERT passages from Supabase, with source cards.

## Security rule (non-negotiable)

- `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY` live **only** in `backend/.env` (never committed, never in the mobile app).
- The mobile app only ever calls `POST /api/chat` on your backend.

## Status

See [PROGRESS.md](PROGRESS.md).
