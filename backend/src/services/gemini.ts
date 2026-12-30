/**
 * Gemini chat service — Milestone 2.
 *
 * Wraps the official `@google/genai` SDK. The API is stateless: there is no
 * "chat session" on Google's side. We rebuild the full transcript from
 * `history` on every call and append the new user message. (The SDK's
 * `ai.chats.create()` helper does exactly this under the hood; we do it
 * explicitly so the data flow is visible and debuggable.)
 *
 * SECURITY: GEMINI_API_KEY lives only in backend/.env and is only read here.
 * It must never appear in mobile code or be sent to the client.
 */
import { GoogleGenAI } from '@google/genai';

export interface HistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** Thrown for server misconfiguration (e.g. missing key) — returns HTTP 500. */
export class ConfigError extends Error {}

// Model name comes from config so a deprecated model is a one-line fix.
const CHAT_MODEL = process.env.GEMINI_CHAT_MODEL ?? 'gemini-3.5-flash-lite';

export { CHAT_MODEL };

// Cap history so a long conversation can't blow up token cost/latency.
// (M4 will move this into a smarter context-window strategy.)
const MAX_HISTORY_TURNS = 20;

/**
 * Curio's scope. Curio only teaches what is in its knowledge base. For now that is
 * Class 10 History, "Nationalism in India". RAG (M3) feeds the textbook text in;
 * this list is the scope rule until topics come from the database.
 */
export const CURRICULUM_SCOPE = 'Class 10 History: Nationalism in India (NCERT)';

/**
 * Grounded answer contract. The model must answer with JSON only:
 *   { "status": "answered" | "insufficient_context" | "clarification_required" | "off_topic",
 *     "answer": string, "citations": number[] }
 * Citations are the [S#] numbers of the passages it used. The server checks them (ragPolicy.ts).
 */
const GROUNDED_INSTRUCTION = `You are Curio, a learning companion for Indian students. You teach ONLY this scope: ${CURRICULUM_SCOPE}.

You receive SOURCES: numbered passages from the textbook. Rules:
- Facts about the topic must come from SOURCES. Cite each such sentence with its number, like [S1] or [S2].
- You may add a little background knowledge, but only when it directly explains the topic in SOURCES. Mark it "(beyond the textbook)" and do not cite it.
- If the question is not about the scope, set status "off_topic" and leave answer empty.
- If SOURCES do not answer the question, set status "insufficient_context". Say honestly that the textbook passages do not cover it, and suggest a topic from the source titles.
- If the question is unclear or could mean several sources, set status "clarification_required". Ask one short question with 2 or 3 options taken from the source titles.
- Otherwise set status "answered".
- Never invent page numbers, chapter numbers, dates, or quotations.
- Keep answers short and clear for a phone screen. Conversation, not a lecture.
- When status is "answered", also give "followUps": exactly two short questions (max 15 words each) the student could ask next. Each must be answerable from SOURCES and must deepen the topic or lead to a related subtopic in SOURCES. Otherwise use an empty list.
- When status is "clarification_required", put 2 or 3 short options in "followUps", each naming one source title the question could mean. Answer should be the one clarifying question.

Output: JSON only, no markdown. {"status": "...", "answer": "...", "citations": [1, 2], "followUps": ["...", "..."]}`;

export interface PassageForPrompt {
  ref: number;
  label: string; // e.g. "Class 10 History › Nationalism in India › The Rowlatt Act"
  content: string;
}

export interface ModelJson {
  status?: unknown;
  answer?: unknown;
  citations?: unknown;
  followUps?: unknown;
}

/**
 * Pull a JSON object out of a model reply. Accepts a bare object, a ```json fenced block,
 * or an object buried in prose. Returns null when no object parses.
 */
export function parseModelJson(raw: string): ModelJson | null {
  if (!raw) return null;
  const candidates: string[] = [raw.trim()];
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  if (fence) candidates.push(fence[1].trim());
  const first = raw.indexOf('{');
  const last = raw.lastIndexOf('}');
  if (first !== -1 && last > first) candidates.push(raw.slice(first, last + 1));
  for (const c of candidates) {
    try {
      const v = JSON.parse(c);
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as ModelJson;
    } catch {
      // try the next candidate
    }
  }
  return null;
}

export interface GroundedReply {
  status: 'answered' | 'insufficient_context' | 'clarification_required' | 'off_topic';
  answer: string;
  citations: unknown; // validated by ragPolicy.validateCitations before use
  followUps: unknown; // validated by ragPolicy.validateFollowUps before use
}

export async function generateGroundedReply(
  question: string,
  passages: PassageForPrompt[],
  history: HistoryTurn[],
  personalisation?: string | null,
): Promise<GroundedReply> {
  const ai = getClient();
  const sourceBlock = passages
    .map((p) => `[S${p.ref}] (${p.label})\n${p.content}`)
    .join('\n\n');
  const contents = [
    ...history.slice(-MAX_HISTORY_TURNS).map((turn) => ({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.content }],
    })),
    { role: 'user', parts: [{ text: `SOURCES:\n${sourceBlock}\n\nSTUDENT QUESTION:\n${question}` }] },
  ];
  const systemInstruction = personalisation
    ? `${GROUNDED_INSTRUCTION}\n\nAbout this student (use naturally where it genuinely helps — never mention that you have this information):\n${personalisation}`
    : GROUNDED_INSTRUCTION;

  // The model sometimes wraps JSON in prose or code fences. Parse tolerantly, retry once,
  // and never show the student an unparsed reply.
  let parsed: ModelJson | null = null;
  let lastRaw = '';
  for (let attempt = 1; attempt <= 2 && !parsed; attempt++) {
    const result = await ai.models.generateContent({
      model: CHAT_MODEL,
      contents,
      config: { systemInstruction, temperature: 0.2, responseMimeType: 'application/json' },
    });
    lastRaw = result.text?.trim() ?? '';
    parsed = parseModelJson(lastRaw);
  }
  if (!parsed) {
    console.error('Model reply was not JSON. First 200 chars:', lastRaw.slice(0, 200).replace(/\s+/g, ' '));
    throw new Error(`Model ${CHAT_MODEL} returned a non-JSON response`);
  }
  return {
    status: (typeof parsed.status === 'string' ? parsed.status : 'insufficient_context') as GroundedReply['status'],
    answer: typeof parsed.answer === 'string' ? parsed.answer.trim() : '',
    citations: parsed.citations,
    followUps: parsed.followUps,
  };
}

/** Fixed refusal sent to the student when a question is out of scope. */
export const OFF_TOPIC_REPLY =
  `I can only help with ${CURRICULUM_SCOPE} right now. Ask me something about that topic and I'll be glad to help.`;

let cachedClient: GoogleGenAI | null = null;

export function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'your-gemini-api-key-here') {
    throw new ConfigError(
      'GEMINI_API_KEY is missing or still the placeholder. Copy backend/.env.example to backend/.env and paste your key from https://aistudio.google.com/apikey',
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey });
  }
  return cachedClient;
}

export const STUDY_SUBJECTS = ['History', 'Geography', 'Political Science', 'Other'] as const;

/**
 * Classify one study session into a subject and a short topic (e.g. "Non-Cooperation Movement").
 * Returns null if Gemini is unavailable or the answer is not usable — the caller falls back safely.
 */
export async function classifyStudyTopic(title: string, question: string): Promise<{ subject: string; topic: string } | null> {
  try {
    const ai = getClient();
    const prompt =
      `Classify this study conversation from an Indian school student.\n` +
      `Return JSON only: {"subject": one of ${JSON.stringify(STUDY_SUBJECTS)}, "topic": a specific 2-5 word textbook topic in English}.\n` +
      `Use "Other" for anything not History, Geography or Political Science. Keep the topic specific (e.g. "Non-Cooperation Movement", not "History").\n` +
      `Conversation title: ${title.slice(0, 200)}\nFirst question: ${question.slice(0, 500)}`;
    const result = await ai.models.generateContent({
      model: CHAT_MODEL,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: { responseMimeType: 'application/json' },
    });
    const parsed = JSON.parse(result.text ?? '{}') as { subject?: unknown; topic?: unknown };
    if (typeof parsed.subject !== 'string' || typeof parsed.topic !== 'string') return null;
    const subject = (STUDY_SUBJECTS as readonly string[]).includes(parsed.subject) ? parsed.subject : 'Other';
    return { subject, topic: parsed.topic };
  } catch (err) {
    console.error('Topic classification failed (using fallback):', err instanceof Error ? err.message : err);
    return null;
  }
}
