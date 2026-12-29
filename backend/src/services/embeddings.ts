/**
 * Embedding service (backend only). One place for every Gemini embedding call.
 *
 * Standard practice applied here:
 *  - Fixed model + dimension, recorded per chunk (content_hash includes both), so a model change re-embeds.
 *  - Task types: RETRIEVAL_DOCUMENT for stored text, RETRIEVAL_QUERY for user questions.
 *  - Batching (fewer round trips) and exponential backoff on rate-limit / transient errors.
 *  - Vectors are L2-normalised. Gemini returns non-normalised vectors at dimensions other than 3072,
 *    and normalising makes cosine and dot-product rankings agree.
 *  - Output is validated (count and dimension) before anything is stored.
 */
import { createHash } from 'node:crypto';
import type { GoogleGenAI } from '@google/genai';

export const EMBED_DIMENSIONS = 768; // must match vector(768) in database/schema.sql
export const DEFAULT_EMBED_MODEL = 'gemini-embedding-001';
export type EmbedTask = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export function embedModel(): string {
  return process.env.GEMINI_EMBED_MODEL ?? DEFAULT_EMBED_MODEL;
}

/** Stable fingerprint of what gets embedded. Changing the text, model or dimension changes it. */
export function fingerprint(text: string, model: string): string {
  return createHash('sha256').update(`${model}|${EMBED_DIMENSIONS}|${text}`).digest('hex');
}

export function normalise(v: number[]): number[] {
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return norm === 0 ? v : v.map((x) => x / norm);
}

const RETRYABLE = /429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|DEADLINE_EXCEEDED|fetch failed|ECONNRESET|ETIMEDOUT/i;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function embedTexts(
  ai: GoogleGenAI,
  texts: string[],
  task: EmbedTask,
  opts: { batchSize?: number; maxAttempts?: number; model?: string } = {},
): Promise<number[][]> {
  const model = opts.model ?? embedModel();
  const batchSize = opts.batchSize ?? 50;
  const maxAttempts = opts.maxAttempts ?? 5;
  const out: number[][] = [];

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await ai.models.embedContent({
          model,
          contents: batch,
          config: { outputDimensionality: EMBED_DIMENSIONS, taskType: task },
        });
        const values = (res.embeddings ?? []).map((e) => e.values ?? []);
        if (values.length !== batch.length || values.some((v) => v.length !== EMBED_DIMENSIONS)) {
          throw new Error(`Embedding mismatch: expected ${batch.length} vectors of ${EMBED_DIMENSIONS} dimensions`);
        }
        out.push(...values.map(normalise));
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (attempt >= maxAttempts || !RETRYABLE.test(msg)) throw err;
        await sleep(1000 * 2 ** attempt); // 2s, 4s, 8s, 16s
      }
    }
  }
  return out;
}
