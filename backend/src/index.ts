import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { chatRouter } from './routes/chat.js';
import { plansRouter } from './routes/plans.js';
import { progressRouter } from './routes/progress.js';
import { getAdmin, serviceKeyRole as serviceKeyRoleName } from './services/supabaseAdmin.js';

// Load backend/.env (and .env.local) from THIS folder, whatever folder the
// server is started from. Fixes "keys missing" when run from the repo root.
const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: resolve(backendDir, '.env.local') });
dotenv.config({ path: resolve(backendDir, '.env') });

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Health check — Milestone 2 verification: GET /health → {"status":"ok"}
app.get('/health', async (_req, res) => {
  const admin = getAdmin();
  let database = 'not_configured';
  if (admin) {
    const { error } = await admin.from('user_plans').select('user_id').limit(1);
    database = !error
      ? 'ok'
      : error.code === '42P01'
        ? 'setup_needed: run database/003_plans_and_usage.sql in Supabase'
        : `error: ${error.message}`;
  }
  // Reports WHAT is configured, never the secret values themselves.
  res.json({
    status: 'ok',
    service: 'curio-backend',
    version: '0.1.0',
    ai: {
      geminiKeySet: !!process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your-gemini-api-key-here',
      model: process.env.GEMINI_CHAT_MODEL ?? 'gemini-3.5-flash-lite',
    },
    accounts: { supabaseConfigured: !!admin, limitsEnforced: !!admin, serviceKeyRole: serviceKeyRoleName(), database },
  });
});

/* ---------------------------------------------------------------------------
 * DEV-ONLY LOGIN RELAY (PKCE) — remove or gate behind NODE_ENV in Milestone 7.
 *
 * The OAuth code returns to this plain HTTP endpoint. The app polls for that
 * code; a validated app link on the success page only brings the app forward.
 *
 *   1. The app starts Google sign-in with redirectTo = <this server>/auth/return
 *   2. After Google login, Supabase redirects the browser to that PLAIN http
 *      page — every browser on earth can open an http page.
 *   3. This server stores the one-time ?code= and returns to the app.
 *   4. The app (polling /auth/last-code) picks the code up and exchanges it
 *      for a session. PKCE: the code is worthless without the code_verifier,
 *      which never leaves the app — so this relay is safe even on open Wi-Fi.
 * ------------------------------------------------------------------------- */

let pendingAuthCode: { code: string; expiresAt: number } | null = null;
let pendingAppReturnTo: string | null = null;
const AUTH_CODE_TTL_MS = 5 * 60 * 1000;

function isAllowedAppReturnTo(value: string, requestHost: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }

  if (url.search || url.hash) return false;
  if (url.protocol === 'curio:') {
    return (
      (url.hostname === '' && ['', '/'].includes(url.pathname)) ||
      (url.hostname === 'auth' && url.pathname === '/callback')
    );
  }

  return (
    url.protocol === 'exp:' &&
    url.hostname === requestHost &&
    ['', '/', '/--/', '/--/auth/callback', '/auth/callback'].includes(url.pathname)
  );
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });

const relayPage = (title: string, message: string, ok: boolean, appReturnTo?: string | null) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Curio — sign in</title></head>
<body style="margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:${ok ? '#0E7A5F' : '#B3261E'};color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;">
<div style="text-align:center;padding:32px;max-width:420px;">
  <div style="font-size:64px;line-height:1;">${ok ? '✅' : '⚠️'}</div>
  <h1 style="font-size:26px;margin:16px 0 8px;">${escapeHtml(title)}</h1>
  <p style="font-size:16px;line-height:1.5;opacity:.92;">${escapeHtml(message)}</p>
  ${
    appReturnTo
      ? `<a href="${escapeHtml(appReturnTo)}" style="display:inline-block;margin-top:18px;padding:12px 20px;border-radius:8px;background:#fff;color:#0E7A5F;font-weight:600;text-decoration:none;">Return to Curio</a>
  <script>setTimeout(() => { window.location.href = ${JSON.stringify(appReturnTo)}; }, 500);</script>`
      : ''
  }
  <p style="margin-top:28px;font-size:13px;opacity:.7;">Curio · NCERT learning companion</p>
</div>
</body></html>`;

/** Clear any stale code from a previous attempt (called by the app first). */
app.get('/auth/reset', (_req, res) => {
  pendingAuthCode = null;
  const returnTo = _req.query.return_to;
  if (returnTo !== undefined) {
    if (typeof returnTo !== 'string' || !isAllowedAppReturnTo(returnTo, _req.hostname)) {
      res.status(400).json({ error: 'Invalid app return URI' });
      return;
    }
    pendingAppReturnTo = returnTo;
  } else {
    pendingAppReturnTo = null;
  }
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
  pendingAuthCode = { code, expiresAt: Date.now() + AUTH_CODE_TTL_MS };
  const appReturnTo = pendingAppReturnTo;
  pendingAppReturnTo = null;
  res.send(
    relayPage(
      'You are signed in!',
      'Your login is complete. Tap Return to Curio. If the app does not open, press Android Back; Curio is still waiting to finish sign-in.',
      true,
      appReturnTo,
    ),
  );
});

/** The app polls this until it successfully exchanges the PKCE code. */
app.get('/auth/last-code', (_req, res) => {
  if (pendingAuthCode && pendingAuthCode.expiresAt <= Date.now()) {
    pendingAuthCode = null;
  }
  const code = pendingAuthCode?.code ?? null;
  res.json({ code });
});

/** Clear the relay code only after the app confirms a successful exchange. */
app.post('/auth/complete', (req, res) => {
  const code = req.body?.code;
  if (typeof code !== 'string') {
    res.status(400).json({ error: 'A login code is required' });
    return;
  }
  if (pendingAuthCode?.code === code) {
    pendingAuthCode = null;
  }
  res.json({ ok: true });
});

// Chat endpoint — real Gemini wiring (Milestone 2). RAG lands in Milestone 3.
app.use(chatRouter);
app.use(plansRouter);
app.use(progressRouter);

const PORT = Number(process.env.PORT ?? 3000);
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Curio backend listening on http://0.0.0.0:${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});
