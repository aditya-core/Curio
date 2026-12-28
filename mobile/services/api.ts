import type { ChatRequest, ChatResponse, ExploreData, PlanCatalogItem, PlanState, ProgressData } from '../types';

/** An error from the backend, carrying the HTTP status and any structured body. */
export class ApiError extends Error {
  status: number;
  body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>, message: string) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

async function readBody(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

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
    const body = await readBody(res);
    const message = typeof body.message === 'string' ? body.message : `Backend error ${res.status}`;
    throw new ApiError(res.status, body, message);
  }

  return (await res.json()) as ChatResponse;
}

/** Public plan catalogue (Free / Go / Pro). */
export async function fetchPlanCatalog(): Promise<PlanCatalogItem[]> {
  if (!isBackendConfigured()) return [];
  const res = await fetch(`${API_BASE_URL}/api/plans`);
  if (!res.ok) throw new ApiError(res.status, await readBody(res), 'Could not load plans');
  return ((await res.json()) as { plans: PlanCatalogItem[] }).plans;
}

/** The signed-in user's plan and today's usage. */
export async function fetchMyPlan(accessToken: string): Promise<PlanState> {
  const res = await fetch(`${API_BASE_URL}/api/me/plan`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new ApiError(res.status, await readBody(res), 'Could not load your plan');
  return (await res.json()) as PlanState;
}

/** Record one finished study session (chat). Backend classifies the topic. */
export async function recordStudySession(
  accessToken: string,
  body: { kind: 'chat' | 'voice'; conversationId?: string; title: string; firstQuestion: string; durationSeconds: number },
): Promise<{ saved: boolean; topic?: string; subject?: string; published?: boolean }> {
  const res = await fetch(`${API_BASE_URL}/api/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new ApiError(res.status, await readBody(res), 'Could not save study session');
  return (await res.json()) as { saved: boolean; topic?: string; subject?: string; published?: boolean };
}

export async function fetchProgress(accessToken: string): Promise<ProgressData> {
  const res = await fetch(`${API_BASE_URL}/api/progress`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new ApiError(res.status, await readBody(res), 'Could not load progress');
  return (await res.json()) as ProgressData;
}

export async function fetchExplore(accessToken: string): Promise<ExploreData> {
  const res = await fetch(`${API_BASE_URL}/api/explore`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new ApiError(res.status, await readBody(res), 'Could not load Explore');
  return (await res.json()) as ExploreData;
}
