/**
 * RAG policy: pure rules, no network. Everything that decides what the student sees is here,
 * so it can be tested without Gemini or Supabase (see scripts/test-rag-policy.ts).
 */
import type { Source, ChatStatus } from '../types/contracts.js';

export interface SearchRow {
  chunk_id: number;
  document_id: string;
  class_number: number;
  subject: string;
  book_title: string;
  chapter_number: number;
  chapter_title: string;
  chunk_code: number;
  subtopic_title: string;
  seq: number;
  content: string;
  vector_similarity: number | null;
  keyword_rank: number | null;
  score: number;
}

export interface Passage {
  ref: number; // 1-based, shown to the model as [S#]
  chunkId: number;
  chunkCode: number;
  classNumber: number;
  subject: string;
  bookTitle: string;
  chapterNumber: number;
  chapterTitle: string;
  subtopicTitle: string;
  seq: number;
  content: string;
  similarity: number;
}

/**
 * Below this best vector similarity the question is treated as outside the scope (refused, no model call).
 * Set from the first evaluation (scripts/eval-rag.ts, 30 in-scope / 12 off-topic):
 *   in-scope best similarity 0.647–0.808; off-topic 0.457–0.552. 0.60 sits in the gap.
 * Re-check with the holdout set in eval/questions.json before changing it.
 */
export const MIN_SIMILARITY = Number(process.env.RAG_MIN_SIMILARITY ?? 0.6);
/** How many passages the model sees at most. */
export const MAX_PASSAGES = 6;
/** Passages from one subtopic allowed, so answers reflect the chapter and not one paragraph. */
export const MAX_PER_SUBTOPIC = 2;

/** Ranked rows → passages, with a per-subtopic cap for variety. Keeps the search order. */
export function selectPassages(rows: SearchRow[], maxTotal = MAX_PASSAGES, maxPerSubtopic = MAX_PER_SUBTOPIC): Passage[] {
  const perCode = new Map<number, number>();
  const out: Passage[] = [];
  for (const r of rows) {
    if (out.length >= maxTotal) break;
    const used = perCode.get(r.chunk_code) ?? 0;
    if (used >= maxPerSubtopic) continue;
    perCode.set(r.chunk_code, used + 1);
    out.push({
      ref: out.length + 1,
      chunkId: r.chunk_id,
      chunkCode: r.chunk_code,
      classNumber: r.class_number,
      subject: r.subject,
      bookTitle: r.book_title,
      chapterNumber: r.chapter_number,
      chapterTitle: r.chapter_title,
      subtopicTitle: r.subtopic_title,
      seq: r.seq,
      content: r.content,
      similarity: r.vector_similarity ?? 0,
    });
  }
  return out;
}

/** Human label for the model and for logs. */
export function passageLabel(p: Passage): string {
  return `Class ${p.classNumber} ${p.subject} › ${p.chapterTitle} › ${p.subtopicTitle}`;
}

/** Decide before any model call: is this question about anything we have? */
export function isOutOfScope(passages: Passage[], minSimilarity = MIN_SIMILARITY): boolean {
  if (passages.length === 0) return true;
  const best = Math.max(...passages.map((p) => p.similarity));
  return best < minSimilarity;
}

/**
 * Citations from the model must point at passages we actually sent. Anything else is dropped.
 * Returns unique ref numbers in the order the model gave them.
 */
export function validateCitations(raw: unknown, passages: Passage[]): number[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set(passages.map((p) => p.ref));
  const out: number[] = [];
  for (const v of raw) {
    const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN;
    if (Number.isInteger(n) && valid.has(n) && !out.includes(n)) out.push(n);
  }
  return out;
}

/**
 * Two follow-up questions for the student. Model suggestions are kept if they are sensible
 * (5–120 characters, unique). Any gap is filled from the subtopic titles of the passages we
 * actually used, so every suggestion points at real textbook material.
 */
export function validateFollowUps(raw: unknown, passages: Passage[], citations: number[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (text: string) => {
    const t = text.trim().replace(/\s+/g, ' ');
    const key = t.toLowerCase();
    if (t.length < 5 || t.length > 120 || seen.has(key) || out.length >= 2) return;
    seen.add(key);
    out.push(t);
  };
  if (Array.isArray(raw)) for (const v of raw) if (typeof v === 'string') add(v);

  // Fill with other subtopics from the same chapter, preferring the ones the answer did not cite.
  const citedCodes = new Set(passages.filter((p) => citations.includes(p.ref)).map((p) => p.chunkCode));
  const others = [...passages].sort((a, b) => Number(citedCodes.has(a.chunkCode)) - Number(citedCodes.has(b.chunkCode)));
  for (const p of others) {
    if (out.length >= 2) break;
    add(`Tell me more about ${p.subtopicTitle}`);
  }
  return out;
}

/**
 * Final status. An "answered" reply with no valid citation is downgraded: the student is never shown
 * a claim the textbook passages cannot back up.
 */
export function finalStatus(modelStatus: string, citations: number[]): ChatStatus {
  const known: ChatStatus[] = ['answered', 'insufficient_context', 'off_topic', 'clarification_required'];
  const status = (known as string[]).includes(modelStatus) ? (modelStatus as ChatStatus) : 'insufficient_context';
  if (status === 'answered' && citations.length === 0) return 'insufficient_context';
  return status;
}

/** Cut text to about max characters, at a word boundary, with an ellipsis. */
export function excerptOf(text: string, max = 360): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.lastIndexOf(' ', max);
  return `${t.slice(0, cut > 0 ? cut : max).trim()}…`;
}

/**
 * Subtopics to offer when the textbook does not cover a question: the closest sections we
 * found, unique, at most three. Real chapter sections only, never invented ones.
 */
export function closestSubtopics(passages: Passage[], max = 3): string[] {
  const out: string[] = [];
  for (const p of passages) {
    if (out.length >= max) break;
    if (!out.includes(p.subtopicTitle)) out.push(p.subtopicTitle);
  }
  return out;
}

/** Sources shown as cards: only the passages the answer cited, in citation order. */
export function sourcesFor(citations: number[], passages: Passage[]): Source[] {
  const byRef = new Map(passages.map((p) => [p.ref, p]));
  return citations
    .map((ref) => byRef.get(ref))
    .filter((p): p is Passage => !!p)
    .map((p) => ({
      class: p.classNumber,
      subject: p.subject,
      chapter: p.chapterTitle,
      subtopic: p.subtopicTitle,
      chunkCode: p.chunkCode,
      excerpt: excerptOf(p.content),
    }));
}

/**
 * Short questions ("Why did they do that?") need the previous student question for retrieval.
 * Otherwise they match nothing useful. Long questions are used as they are.
 */
export function retrievalQuery(message: string, history: { role: string; content: string }[]): string {
  const trimmed = message.trim();
  if (trimmed.length >= 40) return trimmed;
  const lastUser = [...history].reverse().find((t) => t.role === 'user');
  return lastUser ? `${lastUser.content.trim()} ${trimmed}` : trimmed;
}
