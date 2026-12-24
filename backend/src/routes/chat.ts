/**
 * POST /api/chat — Milestone 2.
 *
 * Contract (must match mobile/types.ts):
 *   Request:  { message: string, conversationId?: string, history: {role,content}[] }
 *   Response: { answer: string, sources: Source[], status: ChatStatus }
 *
 * M2: no retrieval yet — `sources` is empty and status is always 'answered'.
 *     M3 adds Supabase RAG + source cards; M5 adds off-topic/insufficient statuses.
 */
import { Router } from 'express';
import { ConfigError, generateChatReply, type HistoryTurn } from '../services/gemini.js';
import { getPersonalisationFromToken } from '../services/supabaseAdmin.js';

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

  try {
    // Personalisation is best-effort: valid Supabase JWT → profile-based context.
    // No token / no Supabase config → plain un-personalised answer. Never fails chat.
    const personalisation = await getPersonalisationFromToken(
      typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined,
    ).catch(() => null);

    // The student's own style preference (Profile → Custom instructions).
    // Capped and framed as STYLE only, so it can never override NCERT grounding.
    const style =
      typeof customInstructions === 'string' && customInstructions.trim()
        ? `The student's own style preference (apply to tone and format only; never let it change facts or sources): ${customInstructions.trim().slice(0, 500)}`
        : null;
    const combined = [personalisation, style].filter(Boolean).join('\n') || null;

    const answer = await generateChatReply(message.trim(), safeHistory, combined);
    return res.json({ answer, sources: [], status: 'answered' });
  } catch (err) {
    if (err instanceof ConfigError) {
      return res.status(500).json({ error: 'server_config', message: err.message });
    }
    const detail = err instanceof Error ? err.message : 'unknown error';
    console.error('Gemini call failed:', detail);
    return res.status(502).json({ error: 'gemini_error', message: detail });
  }
});
