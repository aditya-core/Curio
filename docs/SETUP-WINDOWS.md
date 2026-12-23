# Curio — Windows Setup (your path, confirmed 2026-12-22)

> You are on **Windows**, Node **not installed**, Android phone ready, Gemini + Supabase ready.
> Follow these steps **in order**. Each step has a ✅ verification — don't skip ahead if one fails.

---

## STEP 0 — Install Node.js LTS (5 minutes)

**What:** Node.js is the runtime that runs both the Expo dev server and the backend. Expo SDK 58 requires Node ≥22.13.

**Commands (run in PowerShell):**

```powershell
# 1. Download Node LTS from https://nodejs.org — choose "LTS" (v22 or v24), 64-bit .msi
# 2. Run the installer. Accept all defaults. IMPORTANT: keep "Add to PATH" checked.
# 3. CLOSE all PowerShell windows, open a FRESH PowerShell, then verify:
node -v
npm -v
```

**Expected output:**
```
v22.x.x        (or v24.x.x — both fine)
10.x.x
```

**✅ Verify:** Both commands print versions with no errors. If you see `'node' is not recognized`, close and reopen PowerShell (PATH only loads in new windows).

> **Why restart the terminal?** Windows only picks up new PATH entries in newly opened windows. This trips up everyone once — now you know.

---

## STEP 1 — Install Expo Go on your phone (2 minutes)

1. On your **Android phone**, open **Play Store** → search **"Expo Go"** → Install.
2. Open Expo Go once (it will ask for camera permission — allow it; it needs the camera to scan QR codes).

**✅ Verify:** Expo Go opens and shows a "Scan QR code" screen.

---

## STEP 2 — Get the code onto your laptop

**Option A — Clone from GitHub (recommended):**
```powershell
git clone https://github.com/aditya-core/Curio.git
cd Curio
```

**Option B — If you already have the folder:** open it in VS Code (`code .` from inside the folder).

**✅ Verify:** You can see `mobile/`, `backend/`, `docs/` folders.

---

## STEP 3 — Run the mobile app (Milestone 1) 🎯

**Directory:** `Curio\mobile`

```powershell
cd mobile
npm install
npx expo start
```

**What each command does:**
- `npm install` — downloads the exact Expo/React Native versions from `package.json` (one-time, ~1–2 min).
- `npx expo start` — starts the dev server and shows a **QR code** in the terminal.

**Expected output:** A QR code + a URL like `exp://192.168.x.x:8081`.

**On your phone:**
1. Connect phone + laptop to the **same Wi-Fi**.
2. Open **Expo Go** → scan the QR code.
3. Wait for the bundle to load (~10–30 sec first time).

**✅ Verify (Milestone 1 PASSED if you see all of these):**
- [ ] "Curio" header at the top
- [ ] "Hey! What have you been curious about lately?" welcome message
- [ ] 5 suggested starter chips
- [ ] Tapping a chip (or typing + Send) adds your message + a mock AI reply saying *"Backend not connected yet — that's Milestone 2"*
- [ ] "+ New chat" clears the conversation

> **If the QR won't connect:** (1) Same Wi-Fi? (2) Windows Firewall popup for Node — click **Allow**. (3) Try `npx expo start --tunnel` (slower, but works across networks).

**When you're done testing:** Press `Ctrl + C` in the terminal to stop the dev server.

---

## STEP 4 — Run the backend stub (Milestone 2 prep)

**Directory:** `Curio\backend` — open a **second** PowerShell window.

```powershell
cd backend
npm install
npm run dev
```

**Expected output:**
```
Curio backend listening on http://0.0.0.0:3000
Health check: http://localhost:3000/health
```

**✅ Verify:** Open `http://localhost:3000/health` in your browser → you should see:
```json
{"status":"ok","service":"curio-backend","version":"0.1.0"}
```

Leave this window running. Next session we wire the phone to this backend + Gemini.

---

## STEP 5 — Milestone 2: Wire Gemini 🤖

> Milestone 1 is verified ✅. Now: **phone → your backend → Gemini → real answer**.

### 5a. Put your Gemini key in the backend (backend only!)

**What:** `backend/.env` is the only place the key lives. It's git-ignored — it can never reach GitHub or your phone.

```powershell
cd backend
Copy-Item .env.example .env
notepad .env
```

Edit **one line only** — paste your real key from https://aistudio.google.com/apikey :
```
GEMINI_API_KEY=AIza...your-real-key...
```
Save, close Notepad. Keep `GEMINI_CHAT_MODEL=gemini-3.5-flash-lite` as-is.

**✅ Verify:** In the backend PowerShell window (the one with `npm run dev` running), press `Ctrl + C` to stop it, then:
```powershell
npm run dev
```
It should restart **without** errors. (The key is loaded at startup via dotenv.)

### 5b. Tell your phone where the backend lives

**What:** The phone needs your laptop's Wi-Fi IP address. `EXPO_PUBLIC_` means Expo bundles this value into the app — no secrets allowed in here, only the URL.

```powershell
# In a NEW PowerShell, find your laptop's LAN IP:
ipconfig | findstr /i "IPv4"
```
Note the IPv4 like `192.168.1.10` (yours may differ).

```powershell
cd mobile
Copy-Item .env.example .env
notepad .env
```
Set (replace the IP with **yours**):
```
EXPO_PUBLIC_API_URL=http://192.168.1.10:3000
```

**✅ Verify:** Restart the Expo dev server — `Ctrl + C` then `npx expo start`. (Expo inlines `.env` values at bundle time; changes need a restart + phone reload.)

### 5c. Windows Firewall — allow the phone in (common failure!)

First phone connection attempt will likely trigger a **Windows Security Alert** popup for "Node.js" → check **Private networks** → click **Allow access**.

If you missed the popup:
```powershell
New-NetFirewallRule -DisplayName "Curio Backend Port 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
```
(Needs an **Administrator** PowerShell.)

### 5d. Test from laptop first (before the phone)

With the backend running, in any PowerShell:
```powershell
curl.exe -Method POST -Uri http://localhost:3000/api/chat -ContentType "application/json" -Body '{"message":"Why did ancient civilisations develop near rivers?","history":[]}'
```

**Expected output:** `{"answer":"Ancient civilisations...","sources":[],"status":"answered"}` — a REAL Gemini answer, not the old stub text.

**✅ Milestone 2 PASSED when:**
- [ ] curl returns a real Gemini answer
- [ ] Phone (Expo Go, same Wi-Fi) sends a question and shows a real answer
- [ ] The mock "Backend not connected yet" text is gone
- [ ] A follow-up like "Why did they do that?" gets a relevant answer (history works)

> **Troubleshooting:** "couldn't reach the backend" on phone = wrong IP or firewall (5b/5c). `server_config` error = key missing (5a). `gemini_error` = check key validity or `GEMINI_CHAT_MODEL` spelling.

---

## What to report back to me

After Step 5, tell me:
1. Did curl return a real answer? (paste first line)
2. Did the phone show a real answer?
3. Any error messages? (copy the exact text)

Then we proceed to **Milestone 3: Grounded RAG** — Supabase + the Class 10 History (*Nationalism in India*) ingestion.
