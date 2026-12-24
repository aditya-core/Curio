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
