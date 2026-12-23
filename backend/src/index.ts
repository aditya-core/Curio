import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { chatRouter } from './routes/chat.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Health check — Milestone 2 verification: GET /health → {"status":"ok"}
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'curio-backend', version: '0.1.0' });
});

/* ---------------------------------------------------------------------------
 * DEV-ONLY LOGIN RELAY (PKCE) — remove or gate behind NODE_ENV in Milestone 7.
 *
 * Why this exists: on some devices the OS cannot hand the OAuth redirect back
 * into the app (deep links like curio:// / exp:// never arrive), so the login
 * browser spins forever. This relay removes deep links from the equation:
 *
 *   1. The app starts Google sign-in with redirectTo = <this server>/auth/return
 *   2. After Google login, Supabase redirects the browser to that PLAIN http
 *      page — every browser on earth can open an http page.
 *   3. This server stores the one-time ?code= and shows "You are signed in".
 *   4. The app (polling /auth/last-code) picks the code up and exchanges it
 *      for a session. PKCE: the code is worthless without the code_verifier,
 *      which never leaves the app — so this relay is safe even on open Wi-Fi.
 * ------------------------------------------------------------------------- */

let pendingAuthCode: string | null = null;

const relayPage = (title: string, message: string, ok: boolean) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Curio — sign in</title></head>
<body style="margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:${ok ? '#0E7A5F' : '#B3261E'};color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;">
<div style="text-align:center;padding:32px;max-width:420px;">
  <div style="font-size:64px;line-height:1;">${ok ? '✅' : '⚠️'}</div>
  <h1 style="font-size:26px;margin:16px 0 8px;">${title}</h1>
  <p style="font-size:16px;line-height:1.5;opacity:.92;">${message}</p>
  <p style="margin-top:28px;font-size:13px;opacity:.7;">Curio · NCERT learning companion</p>
</div>
</body></html>`;

/** Clear any stale code from a previous attempt (called by the app first). */
app.get('/auth/reset', (_req, res) => {
  pendingAuthCode = null;
  res.json({ ok: true });
});

/** Supabase redirects the browser here after a successful Google login. */
app.get('/auth/return', (req, res) => {
  const oauthError =
    (typeof req.query.error_description === 'string' && req.query.error_description) ||
    (typeof req.query.error === 'string' && req.query.error) ||
    null;
  if (oauthError) {
    res.status(400).send(relayPage('Sign-in failed', oauthError, false));
    return;
  }
  const code = typeof req.query.code === 'string' ? req.query.code : null;
  if (!code) {
    res
      .status(400)
      .send(relayPage('Sign-in failed', 'The login provider did not return a code. Please try again from the app.', false));
    return;
  }
  pendingAuthCode = code;
  res.send(
    relayPage(
      'You are signed in!',
      'Return to the Curio app — it finishes the login automatically. You can close this tab.',
      true,
    ),
  );
});

/** The app polls this; the code is handed out exactly once, then cleared. */
app.get('/auth/last-code', (_req, res) => {
  const code = pendingAuthCode;
  pendingAuthCode = null;
  res.json({ code });
});

// Chat endpoint — real Gemini wiring (Milestone 2). RAG lands in Milestone 3.
app.use(chatRouter);

const PORT = Number(process.env.PORT ?? 3000);
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Curio backend listening on http://0.0.0.0:${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});
