import type { ChatRequest, ChatResponse } from '../types';

/**
 * Backend base URL.
 * - Set EXPO_PUBLIC_API_URL in mobile/.env (see mobile/.env.example)
 * - Example (same Wi-Fi): http://192.168.1.10:3000
 * - Example (ngrok): https://abc123.ngrok-free.app
 * NEVER put GEMINI_API_KEY or SUPABASE keys here — backend only.
 */
const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? '';

/** A file the user attached in the composer (image or document). */
export interface Attachment {
  id: string;
  name: string;
  kind: 'image' | 'document';
  size?: number;
  uri: string;
}

export function isBackendConfigured(): boolean {
  return API_BASE_URL.length > 0;
}

/**
 * Send a chat message to the backend.
 * `accessToken` (Supabase JWT) is attached as Authorization: Bearer — the
 * backend verifies it and uses the user's profile to personalise the answer.
 */
export async function sendChatMessage(req: ChatRequest, accessToken?: string | null): Promise<ChatResponse> {
  if (!isBackendConfigured()) {
    // Milestone 1/2 mock — replaced by real backend once EXPO_PUBLIC_API_URL is set.
    // Shaped to exercise the full response design: formatting + source cards.
    return {
      answer:
        "Demo reply — the backend isn't connected yet.\n\n" +
        'Once it is, answers will arrive from Gemini and be grounded in NCERT passages. In the meantime, this reply shows how Curio formats answers:\n\n' +
        '- **Key points** arrive as clean lists\n' +
        '- > Blockquotes highlight definitions\n' +
        '- Follow-ups work: try asking "Why did they do that?"\n\n' +
        'Want to connect the backend? It takes about two minutes.',
      sources: [],
      status: 'answered',
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const res = await fetch(`${API_BASE_URL}/api/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify(req),
  });

  if (!res.ok) {
    throw new Error(`Backend error ${res.status}: ${await res.text()}`);
  }

  return (await res.json()) as ChatResponse;
}
