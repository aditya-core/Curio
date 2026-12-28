/**
 * POST /api/chat — Milestone 2.
 *
 * Contract (must match mobile/types.ts):
 *   Request:  { message: string, conversationId?: string, history: {role,content}[] }
 *   Response: { answer: string, sources: Source[], status: ChatStatus }
 *
 * Scope: the model answers only inside the curriculum scope. Off-topic questions get status 'off_topic'
 *     with a fixed refusal. Retrieval (sources) arrives with M3 RAG.
 */
import { Router } from 'express';
import { getAdmin, getPersonalisationFromToken, verifyUserId } from '../services/supabaseAdmin.js';
import { PlanStoreError, getPlanState, recordUsage } from '../services/plans.js';
import { ConfigError, generateChatReply, type HistoryTurn } from '../services/gemini.js';

export const chatRouter = Router();

chatRouter.post('/api/chat', async (req, res) => {
  const { message, history, customInstructions } = (req.body ?? {}) as {
    message?: unknown;
    history?: unknown;
    customInstructions?: unknown;
  };

  if (typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'message is required and must be a non-empty string' });
  }

  // Validate history loosely but safely: keep only well-formed turns.
  const safeHistory: HistoryTurn[] = [];
  if (Array.isArray(history)) {
    for (const raw of history) {
      const turn = raw as { role?: unknown; content?: unknown };
      if (
        (turn.role === 'user' || turn.role === 'assistant') &&
        typeof turn.content === 'string' &&
        turn.content.length > 0
      ) {
        safeHistory.push({ role: turn.role, content: turn.content });
      }
    }
  }

  // Identity + limits. When Supabase is configured, chat needs a signed-in user
  // and counts against their plan. Without Supabase (local dev only) chat stays
  // open so the core loop can still be tested.
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
  const limitsOn = !!getAdmin();
  let userId: string | null = null;
  if (limitsOn) {
    userId = await verifyUserId(authHeader).catch(() => null);
    if (!userId) {
      return res.status(401).json({ error: 'sign_in_required', message: 'Please sign in to ask Curio questions.' });
    }
    let state;
    try {
      state = await getPlanState(userId);
    } catch (e) {
      // Fail closed: no plan check → no answer. The message says what to fix.
      const setup = e instanceof PlanStoreError && e.kind === 'setup';
      return res.status(503).json({
        error: setup ? 'database_setup' : 'plan_unavailable',
        message: e instanceof Error ? e.message : 'Could not check your plan. Try again in a moment.',
      });
    }
    if (state.remaining <= 0) {
      return res.status(429).json({
        error: 'limit_reached',
        message: `You've used today's ${state.limit} questions on the ${state.name} plan.`,
        plan: state.plan,
        used: state.used,
        limit: state.limit,
        resetsAt: state.resetsAt,
      });
    }
  }

  try {
    // Personalisation is best-effort: valid Supabase JWT → profile-based context.
    // No token / no Supabase config → plain un-personalised answer. Never fails chat.
    const personalisation = await getPersonalisationFromToken(
      authHeader,
    ).catch(() => null);

    // The student's own style preference (Profile → Custom instructions).
    // Capped and framed as STYLE only, so it can never override NCERT grounding.
    const style =
      typeof customInstructions === 'string' && customInstructions.trim()
        ? `The student's own style preference (apply to tone and format only; never let it change facts or sources): ${customInstructions.trim().slice(0, 500)}`
        : null;
    const combined = [personalisation, style].filter(Boolean).join('\n') || null;

    const reply = await generateChatReply(message.trim(), safeHistory, combined);
    if (userId) await recordUsage(userId);
    return res.json({ answer: reply.answer, sources: [], status: reply.status });
  } catch (err) {
    if (err instanceof ConfigError) {
      return res.status(500).json({ error: 'server_config', message: err.message });
    }
    const detail = err instanceof Error ? err.message : 'unknown error';
    console.error('Gemini call failed:', detail);
    return res.status(502).json({ error: 'gemini_error', message: detail });
  }
});
