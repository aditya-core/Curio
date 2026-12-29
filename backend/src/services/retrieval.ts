/**
 * Textbook search for one question: embed the question, then run search_curriculum in Postgres.
 * Backend only. The service key never leaves the server.
 */
import { getAdmin } from './supabaseAdmin.js';
import { getClient } from './gemini.js';
import { embedTexts } from './embeddings.js';
import type { SearchRow } from './ragPolicy.js';

export class RetrievalError extends Error {}

const CANDIDATE_POOL = 40; // candidates per leg before fusion
const MATCH_COUNT = 12; // rows returned before the per-subtopic cap

export async function searchTextbook(query: string): Promise<SearchRow[]> {
  const supabase = getAdmin();
  if (!supabase) throw new RetrievalError('Supabase is not configured.');

  const [vector] = await embedTexts(getClient(), [query], 'RETRIEVAL_QUERY');
  const { data, error } = await supabase.rpc('search_curriculum', {
    query_text: query,
    query_embedding: JSON.stringify(vector),
    match_count: MATCH_COUNT,
    candidate_pool: CANDIDATE_POOL,
  });
  if (error) {
    throw new RetrievalError(
      error.code === '42501'
        ? 'Search is not allowed for the backend. Run database/007 and 008 in Supabase.'
        : `Search failed: ${error.message}`,
    );
  }
  return (data ?? []) as SearchRow[];
}
