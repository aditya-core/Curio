/** Backend copy of the API contract. Keep in step with mobile/types.ts. */
export type ChatStatus = 'answered' | 'insufficient_context' | 'off_topic' | 'clarification_required';

export interface Source {
  class: number;
  subject: string;
  chapter: string;
  subtopic?: string;
  chunkCode?: number;
  /** Short passage text the answer relied on (for the source preview). */
  excerpt?: string;
  pageStart?: number;
  pageEnd?: number;
}
