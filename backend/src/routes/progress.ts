/**
 * Progress + Explore endpoints (all need a signed-in user when Supabase is configured).
 *   POST /api/sessions   → record one study session (chat or voice)
 *   GET  /api/progress   → dashboard numbers for the signed-in user
 *   GET  /api/explore    → curated + popular topics
 */
import { Router } from 'express';
import { getAdmin, verifyUserId } from '../services/supabaseAdmin.js';
import { getExplore, getProgress, recordSession } from '../services/progress.js';

export const progressRouter = Router();

async function requireUser(authHeader: string | undefined): Promise<string | null> {
  if (!getAdmin()) return null;
  return verifyUserId(authHeader).catch(() => null);
}

progressRouter.post('/api/sessions', async (req, res) => {
  if (!getAdmin()) return res.json({ saved: false, reason: 'accounts_not_configured' });
  const userId = await requireUser(typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined);
  if (!userId) return res.status(401).json({ error: 'sign_in_required' });

  const body = (req.body ?? {}) as Record<string, unknown>;
  const kind = body.kind === 'voice' ? 'voice' : 'chat';
  const durationSeconds = typeof body.durationSeconds === 'number' && Number.isFinite(body.durationSeconds) ? body.durationSeconds : -1;
  if (durationSeconds < 0) return res.status(400).json({ error: 'durationSeconds is required' });

  try {
    const result = await recordSession(userId, {
      kind,
      conversationId: typeof body.conversationId === 'string' ? body.conversationId.slice(0, 80) : undefined,
      title: typeof body.title === 'string' ? body.title.slice(0, 200) : '',
      firstQuestion: typeof body.firstQuestion === 'string' ? body.firstQuestion.slice(0, 500) : '',
      durationSeconds,
    });
    return res.json(result);
  } catch (err) {
    console.error('Recording session failed:', err);
    return res.status(503).json({ error: 'session_not_saved', message: err instanceof Error ? err.message : 'Could not save session' });
  }
});

progressRouter.get('/api/progress', async (req, res) => {
  const userId = await requireUser(typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined);
  if (!getAdmin()) return res.status(503).json({ error: 'accounts_not_configured' });
  if (!userId) return res.status(401).json({ error: 'sign_in_required' });
  try {
    return res.json(await getProgress(userId));
  } catch (err) {
    console.error('Progress lookup failed:', err);
    return res.status(503).json({ error: 'progress_unavailable', message: err instanceof Error ? err.message : 'Could not load progress' });
  }
});

progressRouter.get('/api/explore', async (req, res) => {
  const userId = await requireUser(typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined);
  if (!getAdmin()) return res.status(503).json({ error: 'accounts_not_configured' });
  if (!userId) return res.status(401).json({ error: 'sign_in_required' });
  try {
    return res.json(await getExplore());
  } catch (err) {
    console.error('Explore lookup failed:', err);
    return res.status(503).json({ error: 'explore_unavailable', message: err instanceof Error ? err.message : 'Could not load Explore' });
  }
});
