/**
 * Dry run: chunk one NCERT chapter .txt and print what it produces.
 * No database, no Gemini, no network calls.
 *
 * Usage (from backend/):
 *   npx tsx scripts/chunk-ncert.ts ../data/ncert/class10-history-nationalism-ch2.txt --book ncert-c10-history-icw2 --chapter 2 --title "Nationalism in India"
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { chunkChapter, type ChapterMeta } from '../src/services/ncertChunker.js';
import { assertNoOverlaps, blockForChapter, findBook } from '../src/services/curriculumBooks.js';
import { parseChapterArgs } from './chapterArgs.js';

const args = parseChapterArgs(process.argv.slice(2));
assertNoOverlaps();
const book = findBook(args.book);
const meta: ChapterMeta = {
  classNumber: book.classNumber,
  subject: book.subject,
  bookKey: book.bookKey,
  bookTitle: book.title,
  chapterNumber: args.chapter,
  chapterTitle: args.title,
  chunkBlock: blockForChapter(book, args.chapter),
};

const result = chunkChapter(readFileSync(args.file, 'utf8'), meta);

const bySub = new Map<number, { title: string; n: number; chars: number }>();
for (const c of result.chunks) {
  const cur = bySub.get(c.chunkCode) ?? { title: c.subtopicTitle, n: 0, chars: 0 };
  cur.n += 1;
  cur.chars += c.content.length;
  bySub.set(c.chunkCode, cur);
}
console.log(`block ${meta.chunkBlock} → codes ${meta.chunkBlock * 100}–${meta.chunkBlock * 100 + 99}\n`);
for (const [code, v] of bySub) {
  console.log(`${code}  chunks=${String(v.n).padStart(2)}  chars=${String(v.chars).padStart(6)}  ${v.title}`);
}

const { stats } = result;
const vectorBytes = stats.chunks * 768 * 4;
console.log('\n--- stats ---');
console.log(`subtopic codes used : ${stats.subtopics}`);
console.log(`chunks              : ${stats.chunks}`);
console.log(`text characters     : ${stats.chars}`);
console.log(`largest chunk       : ${stats.maxChunkChars} chars`);
console.log(`embeddings (approx) : ${(vectorBytes / 1024).toFixed(0)} KB at 768 dimensions`);

const outPath = args.file.replace(/\.txt$/, '.chunks.json');
writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(`\nwrote ${outPath}`);
