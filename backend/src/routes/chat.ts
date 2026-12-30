/**
 * POST /api/chat — Milestone 2.
 *
 * Contract (must match mobile/types.ts):
 *   Request:  { message: string, conversationId?: string, history: {role,content}[] }
 *   Response: { answer: string, sources: Source[], status: ChatStatus }
 *
 * Scope: the model answers only inside the curriculum scope. Off-topic questions get status 'off_topic'

 */
import { Router } from 'express';
import { getAdmin, getPersonalisationFromToken, verifyUserId } from '../services/supabaseAdmin.js';
import { PlanStoreError, getPlanState, recordUsage } from '../services/plans.js';
import { ConfigError, generateGroundedReply, OFF_TOPIC_REPLY, type HistoryTurn } from '../services/gemini.js';
import { searchTextbook, RetrievalError } from '../services/retrieval.js';
import {
  finalStatus,
  isOutOfScope,
  passageLabel,
  retrievalQuery,
  selectPassages,
  sourcesFor,
  validateCitations,
  validateFollowUps,
  closestSubtopics,
} from '../services/ragPolicy.js';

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
    const personalisation = await getPersonalisationFromToken(authHeader).catch(() => null);

    // The student's own style preference (Profile → Custom instructions). Style only, never facts.
    const style =
      typeof customInstructions === 'string' && customInstructions.trim()
        ? `The student's own style preference (apply to tone and format only; never let it change facts or sources): ${customInstructions.trim().slice(0, 500)}`
        : null;
    const combined = [personalisation, style].filter(Boolean).join('\n') || null;

    // 1. Search the textbook. If search fails we stop: never answer without grounding.
    let rows;
    try {
      rows = await searchTextbook(retrievalQuery(message.trim(), safeHistory));
    } catch (e) {
      if (e instanceof RetrievalError) {
        return res.status(503).json({ error: 'retrieval_unavailable', message: e.message });
      }
      throw e;
    }
    const passages = selectPassages(rows);

    // 2. Out of scope: refuse without spending a model call or the student's daily question.
    if (isOutOfScope(passages)) {
      return res.json({ answer: OFF_TOPIC_REPLY, sources: [], status: 'off_topic' });
    }

    // 3. Grounded answer from the passages only.
    const reply = await generateGroundedReply(
      message.trim(),
      passages.map((p) => ({ ref: p.ref, label: passageLabel(p), content: p.content })),
      safeHistory,
      combined,
    );
    const citations = validateCitations(reply.citations, passages);
    const status = finalStatus(reply.status, citations);
    if (status === 'off_topic') {
      // The model says it is off-topic even though search found something: fixed refusal, no quota used.
      return res.json({ answer: OFF_TOPIC_REPLY, sources: [], status: 'off_topic' });
    }
    // Answered: two follow-up questions. Unclear: 2-3 options to choose from. Otherwise none.
    const followUps =
      status === 'answered' || status === 'clarification_required'
        ? validateFollowUps(reply.followUps, passages, citations)
        : [];
    // Not covered: offer the closest real sections of the chapter instead.
    const suggestions = status === 'insufficient_context' ? closestSubtopics(passages) : [];
    const answer =
      status === 'insufficient_context' && !reply.answer
        ? 'The textbook passages I have do not cover that. Try asking about a topic in Nationalism in India.'
        : reply.answer;
    if (userId) await recordUsage(userId);
    const top = passages[0];
    return res.json({
      answer,
      sources: status === 'answered' ? sourcesFor(citations, passages) : [],
      status,
      followUps,
      suggestions,
      topic: top
        ? { chapterNumber: top.chapterNumber, chapterTitle: top.chapterTitle, subtopic: top.subtopicTitle, chunkCode: top.chunkCode }
        : null,
    });
  } catch (err) {
    if (err instanceof ConfigError) {
      return res.status(500).json({ error: 'server_config', message: err.message });
    }
    const detail = err instanceof Error ? err.message : 'unknown error';
    console.error('Gemini call failed:', detail);
    return res.status(502).json({ error: 'gemini_error', message: detail });
  }
});
