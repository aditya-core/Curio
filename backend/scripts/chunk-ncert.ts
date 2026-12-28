/**
 * Dry run: chunk one NCERT chapter .txt and print what it produces.
 * Writes nothing to the database. No network calls.
 *
 * Usage (from backend/):
 *   npx tsx scripts/chunk-ncert.ts ../data/ncert/class10-history-nationalism-ch2.txt
 *
 * Output: prints the subtopic list and stats, and writes <file>.chunks.json next to the input.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { chunkChapter, type ChapterMeta } from '../src/services/ncertChunker.js';

const file = process.argv[2];
if (!file) {
  console.error('Usage: npx tsx scripts/chunk-ncert.ts <path-to-chapter.txt>');
  process.exit(1);
}

// Metadata for this chapter. Later this comes from a small metadata file per book.
const meta: ChapterMeta = {
  classNumber: 10,
  subject: 'History',
  bookTitle: 'India and the Contemporary World II',
  chapterNumber: 2,
  chapterTitle: 'Nationalism in India',
};

const result = chunkChapter(readFileSync(file, 'utf8'), meta);

// Subtopic summary: code, title, number of chunks, characters.
const bySub = new Map<number, { title: string; n: number; chars: number }>();
for (const c of result.chunks) {
  const cur = bySub.get(c.chunkCode) ?? { title: c.subtopicTitle, n: 0, chars: 0 };
  cur.n += 1;
  cur.chars += c.content.length;
  bySub.set(c.chunkCode, cur);
}
for (const [code, v] of bySub) {
  console.log(`${code}  chunks=${String(v.n).padStart(2)}  chars=${String(v.chars).padStart(6)}  ${v.title}`);
}

const { stats } = result;
const vectorBytes = stats.chunks * 768 * 4; // float32 embedding, 768 dimensions
console.log('\n--- stats ---');
console.log(`subtopic codes used : ${stats.subtopics}`);
console.log(`chunks              : ${stats.chunks}`);
console.log(`text characters     : ${stats.chars}`);
console.log(`largest chunk       : ${stats.maxChunkChars} chars`);
console.log(`embeddings (approx) : ${(vectorBytes / 1024).toFixed(0)} KB at 768 dimensions`);

const outPath = file.replace(/\.txt$/, '.chunks.json');
writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(`\nwrote ${outPath}`);
