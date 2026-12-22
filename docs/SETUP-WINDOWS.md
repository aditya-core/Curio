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

## What to report back to me

After Step 3, tell me:
1. Did the app open on your phone? (yes/no + screenshot if possible)
2. Did tapping a starter chip work?
3. Any error messages? (copy the exact text)

Then we proceed to **Milestone 2: Gemini wiring** — I'll give you the exact `.env` setup + code changes.
