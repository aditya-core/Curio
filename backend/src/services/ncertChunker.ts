/**
 * NCERT chapter chunker (pure functions, no network).
 *
 * Chunk code scheme (agreed with the product owner):
 *   - Every chapter gets its own BLOCK of 100 numbers: chunk_block × 100.
 *     Blocks are reserved per book (see curriculumBooks.ts), so a number is never reused
 *     across classes, subjects or books. NCERT Class 10 History starts at block 1 (Chapter 2 → 200);
 *     an engineering book might start at block 56 (→ 5600).
 *   - Chapter header code  = chunk_block × 100                     (the intro text)
 *   - Subtopic codes       = header + order of heading (1..99)     (201, 202, …)
 *   - The user never sees these codes. They are for retrieval, the AI and tracking.
 *
 * The user never sees these codes. They are for the backend, the AI, and tracking.
 *
 * Each subtopic is split into chunks of roughly MAX_CHUNK_CHARS characters, at sentence
 * boundaries. Chunks keep the subtopic code and get a sequence number, so one subtopic can
 * have several chunks.
 */

export const MAX_CHUNK_CHARS = 1000;

export interface ChapterMeta {
  classNumber: number; // 8..12 (or any class/level, e.g. 'engineering' books use 0)
  subject: string; // 'History' | 'Geography' | 'Political Science' | …
  bookKey: string; // stable id, e.g. 'ncert-c10-history-icw2'
  bookTitle: string; // e.g. 'India and the Contemporary World II'
  chapterNumber: number; // chapter number inside the book (display only)
  chapterTitle: string; // e.g. 'Nationalism in India'
  chunkBlock: number; // globally unique block of 100 numbers for this chapter (from the book's range)
}

export interface ChunkRow {
  chunkCode: number; // subtopic code = chunkBlock × 100 + order
  order: number; // 0 = chapter intro block, 1..99 = headings in reading order
  subtopicTitle: string; // heading text, or the chapter title for the intro block
  seq: number; // 1-based order within the subtopic
  content: string;
}

export interface ChunkResult extends ChapterMeta {
  chunks: ChunkRow[];
  stats: { chunks: number; chars: number; subtopics: number; maxChunkChars: number };
}

/**
 * Label that goes into the embedding (not into the stored text), so a search for a topic name
 * finds the right chunk even when the text itself never repeats the chapter name.
 */
export function chunkLabel(meta: ChapterMeta, row: ChunkRow): string {
  const place = `Class ${meta.classNumber} ${meta.subject} › ${meta.chapterTitle}`;
  return row.order === 0 ? `${place} › Chapter introduction` : `${place} › ${row.subtopicTitle}`;
}

/** Lines that are page furniture, not content. */
function isNoiseLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  if (/^\d{1,3}$/.test(t)) return true; // page numbers
  if (/^Reprint \d{4}-\d{2}$/.test(t)) return true;
  if (t === 'India and the Contemporary World' || t === 'Nationalism in India') return true;
  if (/^Chapter [IVXLC\d]+$/.test(t)) return true; // chapter label, e.g. "Chapter II"
  return false;
}

/** Numbered headings like "1 The First World War…" or "1.1 The Idea of Satyagraha". */
const NUMBERED_HEADING = /^(\d{1,2}(?:\.\d{1,2})?)\s+([A-Z][^]{2,90})$/;
/** Unnumbered section headings that still start a new subtopic. */
const SPECIAL_HEADINGS = new Set(['Conclusion', 'Quit India Movement']);

function isHeading(line: string): string | null {
  const t = line.trim();
  if (SPECIAL_HEADINGS.has(t)) return t;
  const m = NUMBERED_HEADING.exec(t);
  // A numbered heading may end with '?' (e.g. "1.3 Why Non-cooperation?"). Sentences end with '.'.
  if (m && !/[.!,;:]$/.test(t)) return m[2].trim();
  return null;
}

/** Clean wrapped OCR text: join lines, fix known line-break artifacts. */
function joinLines(lines: string[]): string {
  return lines
    .map((l) => l.trim())
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/NonCooperation/g, 'Non-Cooperation')
    .replace(/NonViolence/g, 'Non-Violence')
    .trim();
}

/** Split text into sentences, then pack them into chunks of at most maxChars. */
export function packSentences(text: string, maxChars = MAX_CHUNK_CHARS): string[] {
  const sentences = text.split(/(?<=[.!?’”])\s+(?=[A-Z‘“(0-9])/);
  const out: string[] = [];
  let current = '';
  for (const s of sentences) {
    if (!s) continue;
    if (s.length > maxChars) {
      // A single very long sentence: cut at a space so no chunk is huge.
      if (current) {
        out.push(current);
        current = '';
      }
      let rest = s;
      while (rest.length > maxChars) {
        let cut = rest.lastIndexOf(' ', maxChars);
        if (cut <= 0) cut = maxChars;
        out.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
      }
      current = rest;
      continue;
    }
    if (current && current.length + 1 + s.length > maxChars) {
      out.push(current);
      current = s;
    } else {
      current = current ? `${current} ${s}` : s;
    }
  }
  if (current) out.push(current);
  return out;
}

/** Turn one chapter's raw .txt into chunk rows with chapter/subtopic codes. */
export function chunkChapter(rawText: string, meta: ChapterMeta): ChunkResult {
  if (!Number.isInteger(meta.chunkBlock) || meta.chunkBlock < 1 || meta.chunkBlock > 9_999_999) {
    throw new Error('chunkBlock must be a whole number from 1 to 9999999');
  }
  const header = meta.chunkBlock * 100;

  // Split the raw text into sections at each heading.
  type Section = { title: string; lines: string[] };
  const sections: Section[] = [{ title: meta.chapterTitle, lines: [] }];
  for (const raw of rawText.split(/\r?\n/)) {
    if (isNoiseLine(raw)) continue;
    const heading = isHeading(raw);
    if (heading) {
      sections.push({ title: heading, lines: [] });
    } else {
      sections[sections.length - 1].lines.push(raw);
    }
  }

  const chunks: ChunkRow[] = [];
  let order = 0; // subtopic order: 0 = chapter header block, 1.. = headings
  for (const section of sections) {
    const code = header + order;
    if (order > 99) throw new Error(`More than 99 subtopics in chapter ${meta.chapterNumber}`);
    const text = joinLines(section.lines);
    if (text) {
      const parts = packSentences(text);
      parts.forEach((content, i) =>
        chunks.push({
          chunkCode: code,
          order,
          subtopicTitle: section.title,
          seq: i + 1,
          content,
        }),
      );
    }
    // Every heading uses up a code, even when its text is empty, so codes never shift.
    order += 1;
  }

  const chars = chunks.reduce((n, c) => n + c.content.length, 0);
  return {
    ...meta,
    chunks,
    stats: {
      chunks: chunks.length,
      chars,
      subtopics: new Set(chunks.map((c) => c.chunkCode)).size,
      maxChunkChars: chunks.reduce((m, c) => Math.max(m, c.content.length), 0),
    },
  };
}
