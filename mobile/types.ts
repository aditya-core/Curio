// Curio — shared types (must match backend POST /api/chat contract, master prompt §16)

export type ChatStatus = 'answered' | 'insufficient_context' | 'off_topic' | 'clarification_required';

export interface Source {
  class: number;
  subject: string;
  chapter: string;
  /** Subtopic heading the passage came from (added with RAG). */
  subtopic?: string;
  chunkCode?: number;
  /** Passage text the answer relied on (shown when the card is opened). */
  excerpt?: string;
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
  /** Chapter the answer came from, so the app can show a topic switch. */
  topic?: { chapterNumber: number; chapterTitle: string; subtopic: string; chunkCode: number } | null;
  /** Two suggested next questions (answered), or 2–3 options (clarification). */
  followUps?: string[];
  /** Closest chapter sections, when the textbook does not cover the question. */
  suggestions?: string[];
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

/** Study progress for the signed-in user (GET /api/progress). */
export interface ProgressData {
  today: { minutes: number; goalMinutes: number };
  streak: { days: number; freezesUsedThisWeek: number };
  totalMinutes: number;
  weekMinutes: number;
  heatmap: { day: string; minutes: number }[];
  trend: { day: string; minutes: number }[];
  subjects: { subject: string; minutes: number }[];
  topics: { subject: string; topic: string; minutes: number; published: boolean }[];
}

/** An Explore topic (GET /api/explore). */
export interface ExploreTopic {
  subject: string;
  topic: string;
  source: 'auto' | 'admin';
  note: string | null;
  learners?: number;
  minutes?: number;
}

export interface ExploreData {
  curated: ExploreTopic[];
  popular: ExploreTopic[];
}
