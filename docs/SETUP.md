# Curio — Laptop Setup (exact steps)

> Run each command from the directory shown. Don't skip the verification steps — each milestone must pass before the next.

## Prerequisites checklist

- [ ] VS Code installed
- [ ] Node.js **LTS ≥ 22.13** (Expo SDK 58+ requirement) — check: `node -v`
- [ ] npm — check: `npm -v`
- [ ] Physical Android phone + Expo Go app (Play Store)
- [ ] Google AI Studio account → Gemini API key (free tier OK)
- [ ] Supabase account → new project (free tier OK)
- [ ] Git

### If Node is missing / too old

Download Node LTS from https://nodejs.org (choose the LTS build, ≥22.13), install, then **restart VS Code + terminal** and verify:

```powershell
node -v   # expect v22.x or v24.x
npm -v
```

> **Why Node 22+?** Current Expo SDKs require it. Older Node (16/18) will fail with cryptic errors — upgrading now saves debugging later.

## Accounts (do these first, 10 minutes)

### 1. Gemini API key
1. Go to https://aistudio.google.com/apikey
2. "Create API key" → copy it.
3. Paste into `backend/.env` as `GEMINI_API_KEY` (never commit this file).

### 2. Supabase project
1. Go to https://supabase.com → New project (name: `curio`, region: closest to India, e.g. Mumbai/Singapore).
2. Wait for provisioning (~2 min).
3. Go to **Project Settings → API** and copy:
   - Project URL → `SUPABASE_URL`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY` (backend only!)
   - `anon` key → only if the mobile app ever needs it directly (it shouldn't for MVP).
4. Go to **SQL Editor** and run `database/schema.sql` from this repo.

## Phase 1 — Mobile app skeleton (Milestone 1)

From the **repo root** (`Curio/`):

```powershell
npx create-expo-app@latest mobile --template blank-typescript
cd mobile
npx expo start
```

- Scan the QR code with **Expo Go** on your Android phone (same Wi-Fi).
- ✅ **Verify:** You see the default Expo screen on your phone. That's Milestone 1's first checkpoint.
- Then we replace the default screen with Curio's chat UI (next session step).

> **Why `blank-typescript` and not the default template?** The default template ships Expo Router + tabs navigation we don't need for a single-screen MVP. Blank keeps dependencies minimal on an 8 GB laptop. We can add navigation later if needed.

## Phase 2 — Backend skeleton (Milestone 2 prep)

```powershell
cd ..\backend
npm init -y
npm install express cors dotenv @google/genai @supabase/supabase-js
npm install -D typescript tsx @types/express @types/cors @types/node
```

- Copy `backend/.env.example` → `backend/.env` and fill in your keys.
- ✅ **Verify:** `npm run dev` starts a server; `GET /health` returns `{"status":"ok"}`.

## Phase 3 — Ingestion (Milestone 3 prep)

- Place NCERT PDFs in `ingestion/pdfs/` (start with **one** textbook — see PROGRESS.md for the chosen slice).
- Run the ingestion script (built in Phase 4) to extract → chunk → embed → upload.
- ✅ **Verify:** `SELECT count(*) FROM textbook_chunks;` in Supabase SQL Editor returns > 0.

## Connecting phone ↔ backend (important!)

Your phone can't reach `localhost` on your laptop. Options, in order of preference:

1. **Same Wi-Fi + LAN IP:** Find your laptop's IPv4 (`ipconfig` on Windows), set `EXPO_PUBLIC_API_URL=http://<LAPTOP-IP>:3000` in the mobile app. Phone and laptop must be on the same network.
2. **Tunnel (when on different networks):** `npx ngrok http 3000` → use the HTTPS URL as `EXPO_PUBLIC_API_URL`.

> **Why not localhost?** `localhost` on the phone means *the phone itself*, not your laptop. This is the #1 beginner trap — we'll hit it in Phase 2 and fix it together.

## Troubleshooting quick table

| Symptom | Likely cause | Fix |
|---|---|---|
| `node -v` shows v16/v18 | Old Node | Install Node LTS ≥22, restart terminal |
| QR code won't connect | Different Wi-Fi / firewall | Same Wi-Fi; allow Node through Windows Firewall |
| `localhost` API fails on phone | Phone ≠ laptop | Use LAN IP or ngrok (above) |
| Gemini 404 on model | Deprecated model ID | Use `gemini-3.5-flash-lite` from `.env` |
| pgvector dimension error | Embedding dim ≠ column dim | Both must be 768 (`gemini-embedding-001`) |
