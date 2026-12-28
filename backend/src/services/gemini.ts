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
 * System instruction = Curio's behaviour contract.
 * The model must answer with JSON: { "status": "answered" | "off_topic", "answer": string }.
 * If status is "off_topic", the server replaces the answer with a fixed refusal,
 * so the model can never talk about out-of-scope subjects.
 */
const SYSTEM_INSTRUCTION = `You are Curio, a learning companion for Indian students. You teach ONLY the topics in this scope: ${CURRICULUM_SCOPE}.

Scope rules (strict):
- If the student's message is not about the ongoing topic in that scope, set status to "off_topic". This includes general chat, other subjects, other classes, homework for other topics, coding, jokes, personal advice, and anything else outside the scope. Do not answer those, even partly.
- A question that is clearly a follow-up to the ongoing topic counts as in scope.
- Inside the scope, you may add a little extra background knowledge, but only where it directly explains the ongoing topic. Keep it accurate and say clearly when you go beyond the textbook.
- Never invent textbook page numbers, chapter references, or quotations.

Style rules:
- Conversation, not lectures. Warm, curious, clear. Use everyday analogies when they genuinely help.
- Keep answers concise for a phone screen.

Output: reply with JSON only, no markdown: {"status": "answered" | "off_topic", "answer": "<your reply>"}. For "off_topic", answer may be an empty string.`;

/** Fixed refusal sent to the student when a question is out of scope. */
export const OFF_TOPIC_REPLY =
  `I can only help with ${CURRICULUM_SCOPE} right now. Ask me something about that topic and I'll be glad to help.`;

let cachedClient: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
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

export interface ChatReply {
  status: 'answered' | 'off_topic';
  answer: string;
}

/** Ask Gemini for a reply given the latest message + prior conversation history. */
export async function generateChatReply(
  message: string,
  history: HistoryTurn[],
  personalisation?: string | null,
): Promise<ChatReply> {
  const ai = getClient();

  // Map our API contract onto Gemini's transcript format:
  //   'assistant' → 'model'  (Google calls the AI side "model")
  const contents = [
    ...history.slice(-MAX_HISTORY_TURNS).map((turn) => ({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.content }],
    })),
    { role: 'user', parts: [{ text: message }] },
  ];

  const systemInstruction = personalisation
    ? `${SYSTEM_INSTRUCTION}\n\nAbout this student (use naturally where it genuinely helps — never mention that you have this information):\n${personalisation}`
    : SYSTEM_INSTRUCTION;

  const result = await ai.models.generateContent({
    model: CHAT_MODEL,
    contents,
    config: {
      systemInstruction,
      temperature: 0.3,
      responseMimeType: 'application/json',
    },
  });

  const raw = result.text?.trim() ?? '';
  if (!raw) {
    throw new Error(`Model ${CHAT_MODEL} returned an empty response`);
  }

  let parsed: { status?: unknown; answer?: unknown };
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Never pass unparsed text to the student: the scope status could be lost.
    throw new Error(`Model ${CHAT_MODEL} returned a non-JSON response`);
  }

  if (parsed.status === 'off_topic') {
    return { status: 'off_topic', answer: OFF_TOPIC_REPLY };
  }
  const answer = typeof parsed.answer === 'string' ? parsed.answer.trim() : '';
  if (!answer) {
    throw new Error(`Model ${CHAT_MODEL} returned an empty answer`);
  }
  return { status: 'answered', answer };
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
