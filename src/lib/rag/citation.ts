import { vi } from "../i18n/vi";

/** A cited chunk. page / startMs only when the chunk has them (M6-04 fills them for PDFs and audio/video transcripts). */
export type Citation = { title: string; chunkIndex: number; page?: number; startMs?: number };

export function toCitation(title: string, chunk: { chunk_index: number; page?: number | null; start_ms?: number | null }): Citation {
  const citation: Citation = { title, chunkIndex: chunk.chunk_index };
  if (chunk.page != null) citation.page = chunk.page;
  if (chunk.start_ms != null) citation.startMs = chunk.start_ms;
  return citation;
}

/** Where the chunk sits in its source: "trang 3", "02:15" or "1:02:15"; undefined when unknown. A page wins over a timestamp. */
export function citationPlace(citation: { page?: number | null; startMs?: number | null }) {
  if (citation.page != null) return vi.ai.sourcePage(citation.page);
  if (citation.startMs == null) return undefined;
  const total = Math.floor(citation.startMs / 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  const minutesSeconds = `${two(Math.floor(total / 60) % 60)}:${two(total % 60)}`;
  return total >= 3600 ? `${Math.floor(total / 3600)}:${minutesSeconds}` : minutesSeconds;
}
