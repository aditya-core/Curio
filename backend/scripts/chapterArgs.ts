/** Shared CLI parsing for the chunk and load scripts. */
export interface ChapterArgs {
  file: string;
  book: string;
  chapter: number;
  title: string;
  dryRun: boolean;
}

export function parseChapterArgs(argv: string[]): ChapterArgs {
  const file = argv.find((a) => !a.startsWith('--'));
  const get = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const book = get('--book');
  const chapter = Number(get('--chapter'));
  const title = get('--title');
  if (!file || !book || !Number.isInteger(chapter) || chapter < 1 || !title) {
    console.error(
      'Usage: <file.txt> --book <bookKey> --chapter <number> --title "<chapter title>" [--dry-run]',
    );
    process.exit(1);
  }
  return { file, book, chapter, title, dryRun: argv.includes('--dry-run') };
}
