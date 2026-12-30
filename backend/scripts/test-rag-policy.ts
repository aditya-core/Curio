/**
 * Unit checks for the RAG rules (no network, no Gemini, no Supabase).
 * Run from backend/:  npx tsx scripts/test-rag-policy.ts
 */
import assert from 'node:assert/strict';
import { parseModelJson } from '../src/services/gemini.js';
import {
  finalStatus,
  isOutOfScope,
  retrievalQuery,
  selectPassages,
  sourcesFor,
  validateCitations,
  type SearchRow,
} from '../src/services/ragPolicy.js';

function row(id: number, code: number, sim: number | null): SearchRow {
  return {
    chunk_id: id,
    document_id: 'ncert-c10-history-icw2',
    class_number: 10,
    subject: 'History',
    book_title: 'India and the Contemporary World II',
    chapter_number: 2,
    chapter_title: 'Nationalism in India',
    chunk_code: code,
    subtopic_title: `Section ${code}`,
    seq: id,
    content: `text ${id}`,
    vector_similarity: sim,
    keyword_rank: null,
    score: 0.03,
  };
}

const tests: [string, () => void][] = [
  ['diversity: at most 2 passages per subtopic, order kept', () => {
    const rows = [row(1, 203, 0.9), row(2, 203, 0.89), row(3, 203, 0.88), row(4, 201, 0.7), row(5, 205, 0.6)];
    const p = selectPassages(rows);
    assert.deepEqual(p.map((x) => x.chunkId), [1, 2, 4, 5]);
    assert.deepEqual(p.map((x) => x.ref), [1, 2, 3, 4]);
  }],
  ['passage cap at 6', () => {
    const rows = Array.from({ length: 20 }, (_, i) => row(i + 1, 200 + i, 0.8));
    assert.equal(selectPassages(rows).length, 6);
  }],
  ['out of scope when best similarity is below threshold', () => {
    const p = selectPassages([row(1, 203, 0.3), row(2, 205, 0.25)]);
    assert.equal(isOutOfScope(p, 0.42), true);
  }],
  ['in scope when one passage is above threshold', () => {
    const p = selectPassages([row(1, 203, 0.3), row(2, 205, 0.6)]);
    assert.equal(isOutOfScope(p, 0.42), false);
  }],
  ['no passages is out of scope', () => {
    assert.equal(isOutOfScope([], 0.42), true);
  }],
  ['citations: unknown refs and duplicates are dropped', () => {
    const p = selectPassages([row(1, 203, 0.9), row(2, 205, 0.8)]);
    assert.deepEqual(validateCitations([1, 1, 9, '2', 'x', -1, 1.5], p), [1, 2]);
    assert.deepEqual(validateCitations('1', p), []);
  }],
  ['answered without a valid citation is downgraded', () => {
    assert.equal(finalStatus('answered', []), 'insufficient_context');
    assert.equal(finalStatus('answered', [1]), 'answered');
  }],
  ['unknown model status becomes insufficient_context', () => {
    assert.equal(finalStatus('banana', [1]), 'insufficient_context');
  }],
  ['off_topic and clarification pass through', () => {
    assert.equal(finalStatus('off_topic', []), 'off_topic');
    assert.equal(finalStatus('clarification_required', []), 'clarification_required');
  }],
  ['sources contain only cited passages, in citation order', () => {
    const p = selectPassages([row(1, 203, 0.9), row(2, 205, 0.8), row(3, 207, 0.7)]);
    const s = sourcesFor([3, 1], p);
    assert.deepEqual(s.map((x) => x.chunkCode), [207, 203]);
    assert.equal(s[0].chapter, 'Nationalism in India');
  }],
  ['short follow-up is joined to the previous question', () => {
    const q = retrievalQuery('Why did they do that?', [
      { role: 'user', content: 'Tell me about the Salt March' },
      { role: 'assistant', content: 'It was a 1930 protest.' },
    ]);
    assert.equal(q, 'Tell me about the Salt March Why did they do that?');
  }],
  ['long question is used as it is', () => {
    const long = 'Explain the causes of the Non-Cooperation Movement in detail.';
    assert.equal(retrievalQuery(long, [{ role: 'user', content: 'x' }]), long);
  }],
];

// Follow-up suggestions.
import { validateFollowUps } from '../src/services/ragPolicy.js';
{
  const rows = [row(1, 203, 0.9), row(2, 205, 0.8), row(3, 207, 0.7)];
  const p = selectPassages(rows);
  const two = validateFollowUps(['Why was the Act unpopular?', 'What was the Jallianwala Bagh?'], p, [1]);
  if (two.length !== 2) { console.log('FAIL  follow-ups: keeps two model questions'); process.exit(1); }
  console.log('ok    follow-ups: keeps two model questions');
  const filled = validateFollowUps([], p, [1]);
  if (filled.length !== 2 || filled.some((t) => !t.startsWith('Tell me more about '))) {
    console.log('FAIL  follow-ups: fills from passage subtopics'); process.exit(1);
  }
  console.log('ok    follow-ups: fills from passage subtopics when model gives none');
  const dup = validateFollowUps(['Same question?', 'same question?', 'x', 'Another real question?'], p, [1]);
  if (dup.length !== 2 || dup[0] !== 'Same question?' || dup[1] !== 'Another real question?') {
    console.log('FAIL  follow-ups: drops duplicates and too-short text'); process.exit(1);
  }
  console.log('ok    follow-ups: drops duplicates and too-short text');
}

// Source excerpts and closest sections.
import { excerptOf, closestSubtopics } from '../src/services/ragPolicy.js';
{
  const long = 'word '.repeat(200);
  const e = excerptOf(long, 360);
  if (e.length > 361 || !e.endsWith('…')) { console.log('FAIL  excerpt: caps length with ellipsis'); process.exit(1); }
  if (excerptOf('short text') !== 'short text') { console.log('FAIL  excerpt: keeps short text'); process.exit(1); }
  console.log('ok    excerpt: caps length, keeps short text');
  const p = selectPassages([row(1, 203, 0.9), row(2, 203, 0.8), row(3, 205, 0.7), row(4, 207, 0.6), row(5, 209, 0.5)]);
  const subs = closestSubtopics(p, 3);
  if (subs.length !== 3 || new Set(subs).size !== 3) { console.log('FAIL  closest: three unique sections'); process.exit(1); }
  console.log('ok    closest: three unique real sections');
}

// Model-output parsing (added with the JSON fix).
const parseCases: [string, string, boolean][] = [
  ['bare object', '{"status":"answered","answer":"x","citations":[1]}', true],
  ['fenced json', '```json\n{"status":"answered","answer":"x","citations":[1]}\n```', true],
  ['object in prose', 'Here you go: {"status":"answered","answer":"x","citations":[]} thanks', true],
  ['no json at all', 'The Rowlatt Act was in 1919.', false],
  ['empty', '', false],
];
for (const [name, raw, ok] of parseCases) {
  const got = parseModelJson(raw) !== null;
  if (got !== ok) {
    console.log(`FAIL  parse: ${name}`);
    process.exit(1);
  }
  console.log(`ok    parse: ${name}`);
}

let failed = 0;
for (const [name, fn] of tests) {
  try {
    fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);

