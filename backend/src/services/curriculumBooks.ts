/**
 * Book registry: which block of chunk numbers each book owns.
 *
 * Rule: every book gets a range of blocks (a block = 100 numbers). A chapter uses
 * block = blockStart + chapterNumber − 1. Ranges must never overlap, so every chunk
 * number in the whole library is unique. The loader checks this before writing.
 *
 * To add a book, add one entry here with an unused blockStart. Example: engineering from 56 → 5600.
 */
export interface BookDef {
  bookKey: string;
  classNumber: number;
  subject: string;
  title: string;
  blockStart: number; // first block of the book's range
  blockEnd: number; // last block reserved for this book (inclusive)
}

export const BOOKS: BookDef[] = [
  {
    bookKey: 'ncert-c10-history-icw2',
    classNumber: 10,
    subject: 'History',
    title: 'India and the Contemporary World II',
    blockStart: 1,
    blockEnd: 30, // room for up to 30 chapters
  },
];

export function findBook(bookKey: string): BookDef {
  const b = BOOKS.find((x) => x.bookKey === bookKey);
  if (!b) throw new Error(`Unknown book "${bookKey}". Add it to backend/src/services/curriculumBooks.ts first.`);
  return b;
}

/** Block for a chapter inside a book's range (chapter 1 → blockStart). */
export function blockForChapter(book: BookDef, chapterNumber: number): number {
  if (!Number.isInteger(chapterNumber) || chapterNumber < 1) throw new Error('chapterNumber must be 1 or more');
  const block = book.blockStart + chapterNumber - 1;
  if (block > book.blockEnd) throw new Error(`Chapter ${chapterNumber} is outside the block range of ${book.bookKey}`);
  return block;
}

/** Two books overlap if their block ranges share any number. Used for a startup sanity check. */
export function assertNoOverlaps(books: BookDef[] = BOOKS): void {
  for (let i = 0; i < books.length; i++) {
    for (let j = i + 1; j < books.length; j++) {
      const a = books[i];
      const b = books[j];
      if (a.blockStart <= b.blockEnd && b.blockStart <= a.blockEnd) {
        throw new Error(`Block ranges overlap: ${a.bookKey} and ${b.bookKey}`);
      }
    }
  }
}
