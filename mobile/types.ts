// Curio — shared types (must match backend POST /api/chat contract, master prompt §16)

export type ChatStatus = 'answered' | 'insufficient_context' | 'off_topic' | 'clarification_required';

export interface Source {
  class: number;
  subject: string;
  chapter: string;
  pageStart?: number;
  pageEnd?: number;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: Source[];
  status?: ChatStatus;
  createdAt: number;
}

export interface ChatRequest {
  message: string;
  conversationId?: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  /** Student's style preference (Profile → Custom instructions). Style only. */
  customInstructions?: string;
}

export interface ChatResponse {
  answer: string;
  sources: Source[];
  status: ChatStatus;
}

/** Plan catalogue item (GET /api/plans). Limits are decided by the backend. */
export interface PlanCatalogItem {
  key: 'free' | 'go' | 'pro';
  name: string;
  dailyQuestions: number;
  highlight: boolean;
  features: string[];
}

/** The signed-in user's plan + today's usage (GET /api/me/plan). */
export interface PlanState {
  plan: 'free' | 'go' | 'pro';
  name: string;
  used: number;
  limit: number;
  remaining: number;
  resetsAt: string | null;
}
