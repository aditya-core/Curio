/**
 * Evaluation of retrieval and the out-of-scope gate. Needs live Gemini + Supabase (backend/.env).
 * Makes one embedding call and one search per question. Writes nothing to the database.
 *
 * Run from backend/:  npx tsx scripts/eval-rag.ts
 *
 * Measures:
 *   - hit@5        in-scope questions whose expected section appears in the passages sent to the model
 *   - refused      off-topic questions the gate refuses (should be high)
 *   - falseRefusal in-scope questions the gate refuses (should be 0)
 * and sweeps the similarity threshold to show the trade-off.
 */
import dotenv from 'dotenv';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { searchTextbook } from '../src/services/retrieval.js';
import { selectPassages, MIN_SIMILARITY } from '../src/services/ragPolicy.js';

const here = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(here, '../.env.local') });
dotenv.config({ path: resolve(here, '../.env') });

const set = JSON.parse(readFileSync(resolve(here, '../eval/questions.json'), 'utf8')) as {
  inscope: { q: string; expect: string[] }[];
  offtopic: { q: string }[];
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function bestFor(q: string) {
  const rows = await searchTextbook(q);
  const passages = selectPassages(rows);
  const best = passages.length ? Math.max(...passages.map((p) => p.similarity)) : 0;
  return { passages, best };
}

async function main() {
  const inRows: { q: string; hit: boolean; best: number; titles: string[] }[] = [];
  for (const item of set.inscope) {
    const { passages, best } = await bestFor(item.q);
    const titles = passages.map((p) => p.subtopicTitle);
    const hit = titles.some((t) => item.expect.some((e) => t.includes(e)));
    inRows.push({ q: item.q, hit, best, titles });
    await sleep(200);
  }
  const offRows: { q: string; best: number }[] = [];
  for (const item of set.offtopic) {
    const { best } = await bestFor(item.q);
    offRows.push({ q: item.q, best });
    await sleep(200);
  }

  console.log(`Current threshold: ${MIN_SIMILARITY}\n`);
  console.log('IN-SCOPE');
  for (const r of inRows) {
    console.log(`${r.hit ? 'hit ' : 'MISS'} ${r.best.toFixed(3)}  ${r.q}`);
    if (!r.hit) console.log(`      sections found: ${[...new Set(r.titles)].join(' | ')}`);
  }
  const hits = inRows.filter((r) => r.hit).length;
  console.log(`\nhit@5: ${hits}/${inRows.length} (${((100 * hits) / inRows.length).toFixed(0)}%)`);

  console.log('\nOFF-TOPIC');
  for (const r of offRows) {
    console.log(`${r.best.toFixed(3)}  ${r.q}`);
  }

  // Threshold sweep: correct decisions = in-scope kept + off-topic refused.
  console.log('\nTHRESHOLD SWEEP (threshold → false refusals / off-topic refused)');
  let bestT = MIN_SIMILARITY;
  let bestScore = -1;
  for (let t = 0.2; t <= 0.7001; t += 0.01) {
    const falseRef = inRows.filter((r) => r.best < t).length;
    const refused = offRows.filter((r) => r.best < t).length;
    const score = inRows.length - falseRef + refused;
    if (Math.round(t * 100) % 5 === 0) {
      console.log(`${t.toFixed(2)} → ${falseRef}/${inRows.length} false refusals, ${refused}/${offRows.length} refused`);
    }
    if (score > bestScore || (score === bestScore && t > bestT)) {
      bestScore = score;
      bestT = t;
    }
  }
  console.log(`\nbest threshold by this set: ${bestT.toFixed(2)} (current ${MIN_SIMILARITY})`);
  const curFalse = inRows.filter((r) => r.best < MIN_SIMILARITY).length;
  const curRefused = offRows.filter((r) => r.best < MIN_SIMILARITY).length;
  console.log(`at ${MIN_SIMILARITY}: false refusals ${curFalse}/${inRows.length}, off-topic refused ${curRefused}/${offRows.length}`);
}

main().catch((err) => {
  console.error('Eval failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
