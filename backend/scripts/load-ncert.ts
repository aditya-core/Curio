/**
 * Load one NCERT chapter into Supabase: chunks + Gemini embeddings + topic catalogue.
 * Runs on your laptop. Uses backend/.env (GEMINI_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).
 *
 * Usage (from backend/):
 *   npx tsx scripts/load-ncert.ts ../data/ncert/class10-history-nationalism-ch2.txt --book ncert-c10-history-icw2 --chapter 2 --title "Nationalism in India" --dry-run
 *   (remove --dry-run to write to Supabase)
 *
 * Safe to re-run: the chapter's rows are replaced, not duplicated.
 */
import dotenv from 'dotenv';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { GoogleGenAI } from '@google/genai';
import { chunkChapter, chunkLabel, type ChapterMeta } from '../src/services/ncertChunker.js';
import { assertNoOverlaps, blockForChapter, BOOKS, findBook } from '../src/services/curriculumBooks.js';
import { getAdmin } from '../src/services/supabaseAdmin.js';
import { parseChapterArgs } from './chapterArgs.js';

const here = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(here, '../.env.local') });
dotenv.config({ path: resolve(here, '../.env') });

const EMBED_MODEL = process.env.GEMINI_EMBED_MODEL ?? 'gemini-embedding-001';
const DIMENSIONS = 768; // must match vector(768) in database/schema.sql
const EMBED_BATCH = 50;
const INSERT_BATCH = 50;

async function main() {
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
  const codeFrom = meta.chunkBlock * 100;
  console.log(`Book ${book.bookKey} · chapter ${args.chapter} "${args.title}" · block ${meta.chunkBlock} (codes ${codeFrom}–${codeFrom + 99})`);
  console.log(`${result.stats.chunks} chunks, ${result.stats.subtopics} subtopic codes, ${result.stats.chars} characters`);

  if (args.dryRun) {
    console.log('Dry run: nothing written, no Gemini calls.');
    return;
  }

  const supabase = getAdmin();
  if (!supabase) throw new Error('Supabase is not configured. Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env.');
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.includes('your-')) throw new Error('GEMINI_API_KEY is missing in backend/.env.');

  // 1. Book row. The block range must not overlap any other book already in the database.
  const { data: dbBooks, error: booksErr } = await supabase.from('curriculum_books').select('book_key, block_start, block_end');
  if (booksErr) throw new Error(`curriculum_books: ${booksErr.message}. Did you run database/006_curriculum_registry.sql?`);
  for (const other of dbBooks ?? []) {
    if (other.book_key === book.bookKey) continue;
    if (book.blockStart <= other.block_end && other.block_start <= book.blockEnd) {
      throw new Error(`Block range of ${book.bookKey} overlaps ${other.book_key} in the database. Pick another blockStart.`);
    }
  }
  const { error: bookErr } = await supabase.from('curriculum_books').upsert({
    book_key: book.bookKey,
    class_number: book.classNumber,
    subject: book.subject,
    title: book.title,
    block_start: book.blockStart,
    block_end: book.blockEnd,
  });
  if (bookErr) throw new Error(`curriculum_books upsert: ${bookErr.message}`);

  // 2. Chapter row. A chapter keeps its block forever: it can never move to a different number.
  const { data: existing, error: chErr } = await supabase
    .from('curriculum_chapters')
    .select('chunk_block')
    .eq('book_key', book.bookKey)
    .eq('chapter_number', args.chapter)
    .maybeSingle();
  if (chErr) throw new Error(`curriculum_chapters: ${chErr.message}`);
  if (existing && existing.chunk_block !== meta.chunkBlock) {
    throw new Error(`Chapter ${args.chapter} already has block ${existing.chunk_block}. Blocks never change.`);
  }
  const { error: upChErr } = await supabase.from('curriculum_chapters').upsert({
    book_key: book.bookKey,
    chapter_number: args.chapter,
    chapter_title: args.title,
    chunk_block: meta.chunkBlock,
  });
  if (upChErr) throw new Error(`curriculum_chapters upsert: ${upChErr.message}`);

  // 3. Replace this chapter's chunks and topics (safe to re-run).
  const { error: delChunks } = await supabase
    .from('textbook_chunks')
    .delete()
    .gte('chunk_code', codeFrom)
    .lte('chunk_code', codeFrom + 99);
  if (delChunks) throw new Error(`textbook_chunks delete: ${delChunks.message}`);
  const { error: delTopics } = await supabase
    .from('curriculum_topics')
    .delete()
    .gte('chunk_code', codeFrom)
    .lte('chunk_code', codeFrom + 99);
  if (delTopics) throw new Error(`curriculum_topics delete: ${delTopics.message}`);

  // 4. Embeddings (label + text, so topic names are searchable).
  const ai = new GoogleGenAI({ apiKey });
  const vectors: number[][] = [];
  const texts = result.chunks.map((c) => `${chunkLabel(meta, c)}\n${c.content}`);
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    const batch = texts.slice(i, i + EMBED_BATCH);
    const res = await ai.models.embedContent({
      model: EMBED_MODEL,
      contents: batch,
      config: { outputDimensionality: DIMENSIONS, taskType: 'RETRIEVAL_DOCUMENT' },
    });
    const values = (res.embeddings ?? []).map((e) => e.values ?? []);
    if (values.length !== batch.length || values.some((v) => v.length !== DIMENSIONS)) {
      throw new Error(`Embedding response mismatch at chunk ${i} (expected ${batch.length} × ${DIMENSIONS}).`);
    }
    vectors.push(...values);
    console.log(`embedded ${Math.min(i + EMBED_BATCH, texts.length)}/${texts.length}`);
  }

  // 5. Insert chunks.
  const rows = result.chunks.map((c, i) => ({
    document_id: book.bookKey,
    class_number: book.classNumber,
    subject: book.subject,
    book_title: book.title,
    chapter_number: args.chapter,
    chapter_title: args.title,
    chunk_code: c.chunkCode,
    subtopic_title: c.subtopicTitle,
    seq: c.seq,
    content: c.content,
    embedding: JSON.stringify(vectors[i]),
  }));
  for (let i = 0; i < rows.length; i += INSERT_BATCH) {
    const { error } = await supabase.from('textbook_chunks').insert(rows.slice(i, i + INSERT_BATCH));
    if (error) throw new Error(`textbook_chunks insert: ${error.message}`);
  }

  // 6. Topic catalogue: one row per subtopic code.
  const topicMap = new Map<number, { chunk_code: number; book_key: string; chapter_number: number; subtopic_title: string; subtopic_order: number }>();
  for (const c of result.chunks) {
    if (!topicMap.has(c.chunkCode)) {
      topicMap.set(c.chunkCode, {
        chunk_code: c.chunkCode,
        book_key: book.bookKey,
        chapter_number: args.chapter,
        subtopic_title: c.subtopicTitle,
        subtopic_order: c.order,
      });
    }
  }
  const { error: topicErr } = await supabase.from('curriculum_topics').insert([...topicMap.values()]);
  if (topicErr) throw new Error(`curriculum_topics insert: ${topicErr.message}`);

  console.log(`Done: ${rows.length} chunks and ${topicMap.size} topics written for chapter ${args.chapter}.`);
  console.log(`Books configured: ${BOOKS.map((b) => b.bookKey).join(', ')}`);
}

main().catch((err) => {
  console.error('Load failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
