/**
 * Health check for the curriculum tables. Read-only: it reads counts and never writes.
 * Run from backend/:  npx tsx scripts/check-supabase.ts
 */
import dotenv from 'dotenv';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAdmin, serviceKeyRole } from '../src/services/supabaseAdmin.js';

const here = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(here, '../.env.local') });
dotenv.config({ path: resolve(here, '../.env') });

const TABLES = ['textbook_chunks', 'curriculum_books', 'curriculum_chapters', 'curriculum_topics'];

async function main() {
  console.log(`service key type: ${serviceKeyRole() ?? 'not set'}`);
  const supabase = getAdmin();
  if (!supabase) {
    console.log('FAIL  Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in backend/.env).');
    process.exit(1);
  }
  let failed = false;
  for (const table of TABLES) {
    const { count, error } = await supabase.from(table).select('*', { count: 'exact', head: true });
    if (error) {
      failed = true;
      console.log(`FAIL  ${table}: ${error.code ?? ''} ${error.message}`);
    } else {
      console.log(`ok    ${table}: ${count} rows`);
    }
  }
  if (failed) {
    console.log('\nFix: run database/005, 006 and 007 in the Supabase SQL Editor, in order.');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Check failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
