/**
 * Load one NCERT chapter into Supabase, incrementally.
 *
 * Sync rules (per chunk, keyed by chunk_code + seq):
 *   - unchanged (same content_hash)  → no Gemini call, no write
 *   - new or changed                  → embedded (RETRIEVAL_DOCUMENT), upserted
 *   - no longer in the chapter        → deleted
 * So a re-run after a small edit costs one or two embeddings, not the whole chapter.
 *
 * Runs on your laptop. Uses backend/.env (GEMINI_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).
 *
 * Usage (from backend/):
 *   npx tsx scripts/load-ncert.ts ../data/ncert/class10-history-nationalism-ch2.txt --book ncert-c10-history-icw2 --chapter 2 --title "Nationalism in India" --dry-run
 *   (remove --dry-run to write)
 */
import dotenv from 'dotenv';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { GoogleGenAI } from '@google/genai';
import { chunkChapter, chunkLabel, type ChapterMeta } from '../src/services/ncertChunker.js';
import { assertNoOverlaps, blockForChapter, BOOKS, findBook } from '../src/services/curriculumBooks.js';
import { getAdmin } from '../src/services/supabaseAdmin.js';
import { embedModel, embedTexts, fingerprint, EMBED_DIMENSIONS } from '../src/services/embeddings.js';
import { parseChapterArgs } from './chapterArgs.js';

const here = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(here, '../.env.local') });
dotenv.config({ path: resolve(here, '../.env') });

const WRITE_BATCH = 50;
const PAGE = 1000;

type Supa = NonNullable<ReturnType<typeof getAdmin>>;
type ExistingRow = { id: number; chunk_code: number; seq: number; content_hash: string | null };

/** Read every existing chunk for this chapter's code range (paged, so no silent 1000-row cap). */
async function fetchExisting(supabase: Supa, from: number, to: number): Promise<ExistingRow[]> {
  const rows: ExistingRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase
      .from('textbook_chunks')
      .select('id, chunk_code, seq, content_hash')
      .gte('chunk_code', from)
      .lte('chunk_code', to)
      .order('id', { ascending: true })
      .range(offset, offset + PAGE - 1);
    if (error) throw new Error(`textbook_chunks read: ${error.message}`);
    rows.push(...((data ?? []) as ExistingRow[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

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
  const from = meta.chunkBlock * 100;
  const to = from + 99;
  const model = embedModel();

  // What the chapter should look like now. The fingerprint covers label, text, model and dimension.
  const desired = result.chunks.map((c) => {
    const text = `${chunkLabel(meta, c)}\n${c.content}`;
    return { c, text, hash: fingerprint(text, model), key: `${c.chunkCode}:${c.seq}` };
  });

  console.log(`Book ${book.bookKey} · chapter ${args.chapter} "${args.title}" · block ${meta.chunkBlock} (codes ${from}–${to})`);
  console.log(`${desired.length} chunks, ${result.stats.subtopics} subtopic codes, model ${model}, ${EMBED_DIMENSIONS} dimensions`);

  if (args.dryRun) {
    console.log('Dry run: nothing read or written, no Gemini calls.');
    return;
  }

  const supabase = getAdmin();
  if (!supabase) throw new Error('Supabase is not configured. Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env.');
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.includes('your-')) throw new Error('GEMINI_API_KEY is missing in backend/.env.');

  // 1. Book row. Its block range must not overlap any other book in the database.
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

  // 2. Chapter row. A chapter keeps its block forever.
  const { data: existingChapter, error: chErr } = await supabase
    .from('curriculum_chapters')
    .select('chunk_block')
    .eq('book_key', book.bookKey)
    .eq('chapter_number', args.chapter)
    .maybeSingle();
  if (chErr) throw new Error(`curriculum_chapters: ${chErr.message}`);
  if (existingChapter && existingChapter.chunk_block !== meta.chunkBlock) {
    throw new Error(`Chapter ${args.chapter} already has block ${existingChapter.chunk_block}. Blocks never change.`);
  }
  const { error: upChErr } = await supabase.from('curriculum_chapters').upsert({
    book_key: book.bookKey,
    chapter_number: args.chapter,
    chapter_title: args.title,
    chunk_block: meta.chunkBlock,
  });
  if (upChErr) throw new Error(`curriculum_chapters upsert: ${upChErr.message}`);

  // 3. Diff against what is stored.
  const existing = await fetchExisting(supabase, from, to);
  const byKey = new Map(existing.map((r) => [`${r.chunk_code}:${r.seq}`, r]));
  const wantedKeys = new Set(desired.map((d) => d.key));
  const changed = desired.filter((d) => byKey.get(d.key)?.content_hash !== d.hash);
  const stale = existing.filter((r) => !wantedKeys.has(`${r.chunk_code}:${r.seq}`));
  console.log(`diff: ${desired.length - changed.length} unchanged, ${changed.length} to embed/write, ${stale.length} to remove`);

  // 4. Embed only what changed.
  const ai = new GoogleGenAI({ apiKey });
  const vectors = await embedTexts(ai, changed.map((d) => d.text), 'RETRIEVAL_DOCUMENT', { model });
  console.log(`embedded ${vectors.length} chunks`);

  // 5. Write changed chunks (upsert on chunk_code + seq; never a duplicate).
  for (let i = 0; i < changed.length; i += WRITE_BATCH) {
    const rows = changed.slice(i, i + WRITE_BATCH).map((d, j) => ({
      document_id: book.bookKey,
      class_number: book.classNumber,
      subject: book.subject,
      book_title: book.title,
      chapter_number: args.chapter,
      chapter_title: args.title,
      chunk_code: d.c.chunkCode,
      subtopic_title: d.c.subtopicTitle,
      seq: d.c.seq,
      content: d.c.content,
      content_hash: d.hash,
      embed_model: model,
      embedding: JSON.stringify(vectors[i + j]),
    }));
    const { error } = await supabase.from('textbook_chunks').upsert(rows, { onConflict: 'chunk_code,seq' });
    if (error) throw new Error(`textbook_chunks upsert: ${error.message}`);
  }

  // 6. Remove chunks that are no longer in the chapter.
  const staleIds = stale.map((r) => r.id);
  for (let i = 0; i < staleIds.length; i += WRITE_BATCH) {
    const { error } = await supabase.from('textbook_chunks').delete().in('id', staleIds.slice(i, i + WRITE_BATCH));
    if (error) throw new Error(`textbook_chunks delete: ${error.message}`);
  }

  // 7. Topic catalogue: one row per subtopic code, kept in step with the chapter.
  const topics = new Map<number, { chunk_code: number; book_key: string; chapter_number: number; subtopic_title: string; subtopic_order: number }>();
  for (const d of desired) {
    if (!topics.has(d.c.chunkCode)) {
      topics.set(d.c.chunkCode, {
        chunk_code: d.c.chunkCode,
        book_key: book.bookKey,
        chapter_number: args.chapter,
        subtopic_title: d.c.subtopicTitle,
        subtopic_order: d.c.order,
      });
    }
  }
  const { error: topicErr } = await supabase.from('curriculum_topics').upsert([...topics.values()], { onConflict: 'chunk_code' });
  if (topicErr) throw new Error(`curriculum_topics upsert: ${topicErr.message}`);
  const { data: topicRows, error: topicReadErr } = await supabase
    .from('curriculum_topics')
    .select('chunk_code')
    .gte('chunk_code', from)
    .lte('chunk_code', to);
  if (topicReadErr) throw new Error(`curriculum_topics read: ${topicReadErr.message}`);
  const orphanTopics = (topicRows ?? []).map((t) => t.chunk_code as number).filter((code) => !topics.has(code));
  if (orphanTopics.length) {
    const { error } = await supabase.from('curriculum_topics').delete().in('chunk_code', orphanTopics);
    if (error) throw new Error(`curriculum_topics delete: ${error.message}`);
  }

  console.log(`Done: ${desired.length} chunks in place (${changed.length} written, ${stale.length} removed), ${topics.size} topics. Books configured: ${BOOKS.map((b) => b.bookKey).join(', ')}`);
}

main().catch((err) => {
  console.error('Load failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
