/**
 * Plan endpoints.
 *   GET /api/plans    → public catalogue (what Free / Go / Pro include)
 *   GET /api/me/plan  → the signed-in user's plan + today's usage
 */
import { Router } from 'express';
import { getAdmin, verifyUserId } from '../services/supabaseAdmin.js';
import { PLANS, PlanStoreError, getPlanState } from '../services/plans.js';

export const plansRouter = Router();

plansRouter.get('/api/plans', (_req, res) => {
  res.json({ plans: Object.values(PLANS) });
});

plansRouter.get('/api/me/plan', async (req, res) => {
  if (!getAdmin()) {
    // Local dev without Supabase: there are no accounts, so no limits apply.
    return res.json({ plan: 'free', name: 'Free', used: 0, limit: PLANS.free.dailyQuestions, remaining: PLANS.free.dailyQuestions, resetsAt: null });
  }
  const userId = await verifyUserId(typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined).catch(() => null);
  if (!userId) return res.status(401).json({ error: 'sign_in_required' });
  try {
    return res.json(await getPlanState(userId));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not check your plan.';
    const error = err instanceof PlanStoreError && err.kind === 'setup' ? 'database_setup' : 'plan_unavailable';
    return res.status(503).json({ error, message });
  }
});
