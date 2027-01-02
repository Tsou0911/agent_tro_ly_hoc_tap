/** Longest text sent to the LLM as one passage: an IELTS reading with its questions is about 8,000–10,000 characters. */
export const MAX_PART_CHARS = 16_000;
/** chunkText (parser.ts) repeats at most 100 characters between neighbours; under 30 a match may be a coincidence. */
const MAX_OVERLAP = 100;
const MIN_OVERLAP = 30;

export type PassageRow = { id: string; chunk_index: number; content: string; page: number | null };
export type PassagePart = { text: string; chunks: { id: string; chunk_index: number; text: string }[] };

/** Length of the start of `next` that repeats the end of `previous`, 0 when there is none. */
function overlap(previous: string, next: string): number {
  for (let size = Math.min(MAX_OVERLAP, previous.length, next.length); size >= MIN_OVERLAP; size--) {
    if (previous.endsWith(next.slice(0, size))) return size;
  }
  return 0;
}

/**
 * Rebuilds the text a material was cut from: chunks in order, the repeated text between neighbours removed.
 * Over MAX_PART_CHARS it is split between chunks, where a page ends when that keeps the part at least half full.
 */
export function passageParts(rows: PassageRow[]): PassagePart[] {
  const sorted = [...rows].sort((a, b) => a.chunk_index - b.chunk_index);
  const pieces = sorted.map((row, i) => {
    const previous = sorted[i - 1];
    const newPage = !previous || previous.page !== row.page;
    const repeated = newPage ? 0 : overlap(previous.content, row.content);
    // With an overlap the original spacing is still inside the chunk.
    return { id: row.id, chunk_index: row.chunk_index, newPage, glue: repeated ? "" : newPage ? "\n\n" : "\n", text: row.content.slice(repeated) };
  });
  const join = (from: number, to: number) => pieces.slice(from, to).map((p, i) => (i ? p.glue : "") + p.text).join("");

  const parts: PassagePart[] = [];
  const close = (from: number, to: number) => parts.push({
    text: join(from, to), chunks: pieces.slice(from, to).map(({ id, chunk_index, text }) => ({ id, chunk_index, text })),
  });
  let start = 0;
  let size = 0;
  let pageEnd = 0; // last index in the open part where a page starts and the part before it is at least half full
  for (let i = 0; i < pieces.length; i++) {
    const added = pieces[i].glue.length + pieces[i].text.length;
    if (pieces[i].newPage && size >= MAX_PART_CHARS / 2) pageEnd = i;
    if (i > start && size + added > MAX_PART_CHARS) {
      const cut = pageEnd > start ? pageEnd : i;
      close(start, cut);
      start = cut;
      size = join(start, i).length;
    }
    size += added;
  }
  if (pieces.length) close(start, pieces.length);
  return parts;
}
