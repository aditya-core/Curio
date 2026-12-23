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
 * System instruction = Curio's behaviour contract.
 * NOTE (M3): this placeholder will be replaced by the grounded-answer prompt
 * with retrieval context. The "never invent page numbers/quotes" rule holds
 * from day one, per product rules.
 */
const SYSTEM_INSTRUCTION = `You are Curio, a friendly conversational learning companion for Indian students in Classes 8-12.

Subjects: History, Geography, and Political Science.

Style rules:
- Conversation, not lectures. Warm, curious, clear. Use everyday analogies when they genuinely help.
- Keep answers appropriately concise for a phone chat; expand only when the student asks or the topic needs it.
- Never invent textbook page numbers, chapter references, or quotations. If you are not certain of a specific fact, say so honestly.
- If a question is outside History/Geography/Political Science, briefly note that and invite a question within them.

(Textbook-grounded answers with source cards arrive in a later milestone; until then, be explicit when you are reasoning rather than citing.)`;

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

/** Ask Gemini for a reply given the latest message + prior conversation history. */
export async function generateChatReply(
  message: string,
  history: HistoryTurn[],
  personalisation?: string | null,
): Promise<string> {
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
    },
  });

  const answer = result.text?.trim() ?? '';
  if (!answer) {
    throw new Error(`Model ${CHAT_MODEL} returned an empty response`);
  }
  return answer;
}
