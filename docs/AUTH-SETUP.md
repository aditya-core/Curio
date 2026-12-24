# Curio — Google Login + Supabase Setup (click-by-click)

> Follow this on your Windows laptop while the code is already built.
> Total time: ~20 minutes. Do the steps IN ORDER — each has a ✅ verification.
> 🔒 Never paste any key into the chat with me — they go in `.env` files only.

---

## STEP 0 — What we're connecting (30-second mental model)

```
App (phone) ──"Continue with Google"──▶ Google login page
Google ──▶ Supabase Auth ──▶ back into Curio (signed in!)
The moment the account is created, a DB trigger saves name/email
into YOUR database (public.profiles) — automatically.
```

Two keys, two jobs (this is why it's safe):

| Key | Lives in | Power |
|---|---|---|
| `anon` (public) | `mobile/.env` | Can only touch the signed-in user's OWN profile row (enforced by Row Level Security) |
| `service_role` (secret) | `backend/.env` | Full database access — **never** in the app |

---

## STEP 1 — Create your Supabase project (5 min)

1. Go to **https://supabase.com** → **Sign in** (use your GitHub account — easiest).
2. Click **New project**:
   - **Name:** `curio`
   - **Database Password:** generate one → **save it in Notepad somewhere safe**
   - **Region:** `South Asia (Mumbai)` — closest to you (fastest responses)
3. Wait ~2 minutes for the project to spin up.

**✅ Verify:** You see the Supabase project dashboard.

---

## STEP 2 — Create the database tables (3 min)

1. In Supabase: left sidebar → **SQL Editor** → **New query**.
2. Open `Curio\database\schema.sql` in VS Code → **select all → copy**.
3. Paste into the SQL Editor → click **Run** (or Ctrl+Enter).

**✅ Verify:** Bottom says `Success. No rows returned`.
Then: left sidebar → **Table Editor** → you should see: `profiles`, `textbook_chunks`, `conversations`, `messages`.

> If you see an error mentioning `vector`: enable it — **Database → Extensions** → search `vector` → enable → re-run the SQL.

**If Google login already created your user but the app reports `permission denied for table profiles`:**
In Supabase **SQL Editor**, run:
```sql
grant usage on schema public to authenticated;
grant select, insert, update on table public.profiles to authenticated;
```
These grants let signed-in users access the table; the existing Row Level Security policies still limit them to their own profile. No app restart or Google settings change is needed.

---

## STEP 3 — Get your Supabase keys (2 min)

1. Left sidebar → **Project Settings** (gear) → **API**.
2. Copy three values into Notepad for a moment:
   - **Project URL** → looks like `https://abcdefgh.supabase.co`
   - **anon / public** key → long string starting `eyJ…`
   - **service_role** key → long string starting `eyJ…` (click "Reveal" first)

**✅ Verify:** You have all three in Notepad. (service_role is the SECRET one — treat it like a password.)

---

## STEP 4 — Create Google OAuth credentials (7 min — the fiddly part)

Google requires this before any app can offer "Sign in with Google". Free, no credit card.

1. Go to **https://console.cloud.google.com** → sign in with the Google account you want to use.
2. Top bar → project picker → **New Project** → name it `Curio` → Create → make sure it's selected.
3. Left menu → **APIs & Services → OAuth consent screen** (now called **Google Auth Platform** in newer consoles):
   - User type: **External** → Create
   - App name: `Curio`, User support email: yours, Developer contact: yours → Save and Continue
   - Scopes: **Skip** (defaults are fine) → Save and Continue
   - Test users: **Add yourself** (your Gmail address) → Save and Continue → Back to Dashboard
4. Left menu → **APIs & Services → Credentials** → **+ Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Name: `Curio Supabase`
   - **Authorized redirect URIs** → **+ Add URI** → paste EXACTLY (replace `abcdefgh` with YOUR project ref from Step 3):
     ```
     https://abcdefgh.supabase.co/auth/v1/callback
     ```
   - Create → a popup shows **Client ID** and **Client Secret** → copy both into Notepad.

**✅ Verify:** Notepad now holds: Client ID (ends with `.apps.googleusercontent.com`) + Client Secret.

---

## STEP 5 — Connect Google to Supabase (2 min)

1. Back in Supabase → left sidebar → **Authentication** → **Sign In / Providers** (may be called **Providers**).
2. Click **Google** → toggle **Enable**.
3. Paste your **Client ID** and **Client Secret** from Step 4 → **Save**.

**✅ Verify:** Google provider shows "Enabled".

---

## STEP 6 — Allow the app to receive the login (2 min)

Curio logs in through a **login relay** on your own backend (see "How the login works" below). Supabase sends the OAuth code to the relay over HTTP; the success page then uses the app link only to reopen Curio.

1. Supabase → **Authentication** → **URL Configuration** (may be under **Settings**).
2. **Site URL:** set to `http://YOUR-LAPTOP-IP:3000/auth/return` (the login relay — because Supabase sends *any* unmatched redirect here, this makes login succeed even if a Redirect URLs entry is missing or stale)
3. **Redirect URLs** → **Add URL** → add BOTH of these (replace the IP with your laptop's current Wi-Fi IPv4 address — run `ipconfig` in PowerShell):
   ```
   http://YOUR-LAPTOP-IP:3000/auth/return
   http://localhost:3000/auth/return
   ```
   (Add `curio://` too — the future installed APK will use it.)

**✅ Verify:** Both relay URLs appear in the Redirect URLs list. Save.

### How the login works (PKCE relay — why it cannot hang)

The classic mobile OAuth flow needs the OS to hand the login redirect back into the app via a deep link (`curio://` / `exp://`). Some devices/builds cannot do that handoff, and the login browser then spins forever. Curio avoids the problem entirely:

1. The app asks Supabase for a Google sign-in URL whose `redirectTo` is **your backend**: `http://<laptop-ip>:3000/auth/return`.
2. The browser opens → Google login → Supabase redirects the browser to that **plain http page** — every browser can open it.
3. The backend shows "✅ You are signed in!" and temporarily stores the `?code=`.
4. The app polls `GET /auth/last-code` until it gets the code, exchanges it with `exchangeCodeForSession(code)` (PKCE — the code is useless without the `code_verifier` that only the app holds), then acknowledges the exchange. A dropped poll does not consume the code.

Requirements: the backend must be running (`npm run dev` in `backend/`) whenever you log in, and `EXPO_PUBLIC_API_URL` in `mobile/.env.local` or `mobile/.env` must point to your laptop's current Wi-Fi IP on port `3000` (not Expo's port `8081`). The relay routes are **dev-only** and are removed/replaced when the standalone APK ships (Milestone 7).

---

## STEP 7 — Put the keys in the right files (3 min)

**In `Curio\mobile\.env.local`** (or `.env`; create it if missing):
```
EXPO_PUBLIC_API_URL=http://YOUR-LAPTOP-IP:3000
EXPO_PUBLIC_SUPABASE_URL=https://abcdefgh.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=paste-anon-public-key-here
```

**In `Curio\backend\.env`** (create it — copy from `.env.example` if missing):
```
GEMINI_API_KEY=paste-gemini-key-here
SUPABASE_URL=https://abcdefgh.supabase.co
SUPABASE_SERVICE_ROLE_KEY=paste-service-role-key-here
PORT=3000
```

> ⚠️ **The #1 beginner mistake:** pasting the `service_role` key into `mobile/.env`, or the `anon` key into backend. Check twice. service_role → backend only. anon → mobile only.

**✅ Verify:** Save both files. `.env` files are git-ignored — they can never reach GitHub.

---

## STEP 8 — Run it and log in (3 min) 🎯

```powershell
# Window 1 — backend (REQUIRED for login — it runs the login relay)
cd Curio\backend
npm install
npm run dev

# Window 2 — mobile
cd Curio\mobile
npm install
npx expo start -c
```

**On your phone (Expo Go):**
1. **Kill and reopen** the app (fresh start matters the first time).
2. You should see the **Curio login screen** — NOT the chat page ✅ (this was the whole point).
3. Tap **Continue with Google** → browser opens → pick your Google account.
   - If Google says "app hasn't been verified": click **Continue** (it's in testing mode — you're the test user from Step 4.3).
4. The relay returns you to Curio → **4 onboarding questions** appear. If **Return to Curio** does not reopen the app, use Android **Back** to return to Curio; the app keeps polling for the completed login.
5. Answer them → **Start exploring** → you land in the chat app.

**✅ VERIFY THE DATA SAVED (this is the magic moment):**
Supabase → **Table Editor** → `profiles` → you should see **your row** with your name, email, class, goal, interests — **created without you writing a single line of save code**. That's the trigger working. Also check **Authentication → Users** — your Google account is listed.

---

## Troubleshooting

| Symptom | Cause → Fix |
|---|---|
| Login screen shows "isn't configured yet" | `.env` missing/typo, or Expo not restarted → check `mobile/.env`, `Ctrl+C` + `npx expo start -c` |
| "requested path is invalid" / browser spins forever after Google | Step 6 relay URLs missing or IP changed → add `http://YOUR-CURRENT-IP:3000/auth/return` and save |
| "Cannot reach the Curio backend at …" | Backend not running (`npm run dev` in `backend/`) or old IP in `mobile/.env` → fix, then `npx expo start -c` |
| "Login was cancelled or timed out" | Google login not finished within 3 minutes, or the browser tab closed early → try again |
| Google error `redirect_uri_mismatch` | Step 4 redirect URI typo → must be exactly `https://PROJECT-REF.supabase.co/auth/v1/callback` |
| "app hasn't been verified" | Expected in Testing mode → click Continue (or add yourself as test user in Step 4.3) |
| `permission denied for table profiles` | Run the two `GRANT` statements from Step 2 in Supabase SQL Editor; RLS remains enabled |
| Signed in but profile row missing | SQL from Step 2 didn't run → re-run `schema.sql` |
| Chat answers not personalised | Backend can't verify the token → check `SUPABASE_URL` + `SERVICE_ROLE_KEY` in `backend/.env`, restart backend |

## What to report back

1. Did the login screen appear first? (screenshot if possible)
2. Did Google login complete and return to the app?
3. Do you see YOUR row in `profiles` in the Supabase Table Editor?
4. Did the 4 onboarding questions appear, and did saving land you in chat?
