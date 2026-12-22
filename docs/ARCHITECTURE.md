# Curio — Architecture

## 1. What each piece does (and why)

### Mobile — Expo + React Native + TypeScript
- **What:** Native Android app, one codebase (JS/TS + React).
- **Why Expo:** No Android Studio / emulator needed on an 8 GB laptop. Test instantly with **Expo Go** on a physical phone. Cloud builds (EAS) later for a standalone APK.
- **Alternative considered:** Pure Kotlin (more native, but slower MVP, steeper learning curve for a JS-based team). React Native wins for speed here.
- **Responsibility:** Chat UI only. No API keys. Calls `POST /api/chat`.

### Backend — Node.js + Express + TypeScript
- **What:** Lightweight API server. The *only* component that holds secrets.
- **Why Express over Next.js API routes:** Simpler to run/debug locally (`npm run dev`), easy to deploy anywhere (Render/Railway/VPS), no web framework baggage. Fastify is a fine alternative — Express chosen for ecosystem familiarity.
- **Responsibility:** Receive message → (rewrite query if follow-up) → embed query → pgvector search → build grounded prompt → Gemini → return `{ answer, sources, status }`.

### AI — Gemini API (server-side only)
- **Chat model:** `gemini-3.5-flash-lite` (current, cost-effective; `gemini-2.5-flash` is deprecated as of Dec 2026). Temperature ~0.3. Model ID lives in `backend/.env` as `GEMINI_CHAT_MODEL` so it can be swapped without code changes.
- **Embedding model:** `gemini-embedding-001` with `outputDimensionality: 768`. **Ingestion and query embedding MUST use the same model + dimension** — vectors from different models are not comparable.
- **Why not a local LLM:** 8 GB RAM laptop can't run one comfortably; cloud API is cheaper and simpler for MVP.

### Database — Supabase Postgres + pgvector
- **What:** Stores textbook chunks + 768-dim vectors + metadata (class, subject, book, chapter, pages).
- **Why Supabase:** Managed Postgres, free tier, built-in pgvector, no Docker needed locally.
- **Retrieval:** An RPC function `match_documents(query_embedding, match_threshold, match_count)` does cosine similarity (`<=>`) search. PostgREST can't express vector operators, hence the RPC wrapper.
- **Index:** HNSW with `vector_cosine_ops` (default choice, accurate even on small tables).

### Ingestion — TypeScript script on your laptop
- **What:** `PDF → extract text → clean → chunk (500–800 words, paragraph-aware) → embed → upload`.
- **Why separate:** Re-indexing a textbook must never risk the live app. Safe pattern: ingest to a staging version, verify counts, *then* swap.

## 2. Request flow (RAG)

```
1. App POSTs { message, history } to /api/chat
2. Backend rewrites follow-ups ("Why did they do that?") into standalone queries using recent history
3. Backend embeds rewritten query (gemini-embedding-001, 768-dim)
4. Supabase RPC returns top ~4 chunks (similarity-ranked, metadata-filtered)
5. Backend builds prompt: system persona + retrieved passages + history + user message
6. Gemini generates answer grounded in passages (or says "insufficient context")
7. Backend returns { answer, sources[], status } — status ∈ answered | insufficient_context | off_topic | clarification_required
8. App renders answer + compact source cards
```

## 3. Knowledge boundaries (enforced in the system prompt)

1. Textbook claims ← retrieved passages only.
2. Never invent chapter/page/quotation.
3. Analogies/reasoning allowed, but must not be presented as NCERT statements.
4. Insufficient evidence → honest abstention + offer closest related concept.
5. Off-topic (code, gossip, unrelated tasks) → polite redirect to an educational angle.

## 4. What we deliberately defer (MVP scope discipline)

Auth, profiles, voice, gamification, learning paths, full-corpus indexing, admin dashboards. First: **one vertical slice** (one textbook/chapter set) working end-to-end.
