import type { ChatRequest, ChatResponse } from '../types';

/**
 * Backend base URL.
 * - Set EXPO_PUBLIC_API_URL in mobile/.env (see mobile/.env.example)
 * - Example (same Wi-Fi): http://192.168.1.10:3000
 * - Example (ngrok): https://abc123.ngrok-free.app
 * NEVER put GEMINI_API_KEY or SUPABASE keys here — backend only.
 */
const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL ?? '';

export function isBackendConfigured(): boolean {
  return API_BASE_URL.length > 0;
}

export async function sendChatMessage(req: ChatRequest): Promise<ChatResponse> {
  if (!isBackendConfigured()) {
    // Milestone 1 mock — replaced by real backend in Milestone 2.
    // This lets us test the UI on the phone before the backend exists.
    return {
      answer:
        "Backend not connected yet — that's Milestone 2. For now, the chat UI is working! Once we wire up the backend, I'll answer from NCERT material with source cards.",
      sources: [],
      status: 'answered',
    };
  }

  const res = await fetch(`${API_BASE_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });

  if (!res.ok) {
    throw new Error(`Backend error ${res.status}: ${await res.text()}`);
  }

  return (await res.json()) as ChatResponse;
}
