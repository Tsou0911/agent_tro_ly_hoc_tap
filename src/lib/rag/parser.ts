import "server-only";
import { inflateRawSync } from "node:zlib";
import mammoth from "mammoth";
import { HttpError } from "../api";
import { vi } from "../i18n/vi";
import { sttModel, transcribe, type TimedText } from "../llm/client";
import type { MaterialKind } from "../../types/database";

export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;

export type SupportedMaterialExt = "pdf" | "docx" | "txt" | "md" | "mp3" | "wav" | "vtt" | "srt";
const SUPPORTED_EXTS: readonly SupportedMaterialExt[] = ["pdf", "docx", "txt", "md", "mp3", "wav", "vtt", "srt"];

/** Where a chunk sits in its source, for citations (M6-04): PDF page or audio/transcript time span. */
export type ChunkPlace = { page?: number; start_ms?: number; end_ms?: number };
export type ParsedMaterial = {
  chunks: string[];
  /** meta[i] describes chunks[i]; {} when the format has no page or time. */
  meta: ChunkPlace[];
  ext: SupportedMaterialExt;
  kind: MaterialKind;
  durationSeconds: number | null;
};

export type ChunkOptions = {
  targetChars?: number;
  minBreakChars?: number;
  overlapChars?: number;
};

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/** Ensures a UTF-16 string index never lands in the middle of a surrogate pair. */
function alignCodePoint(text: string, index: number, direction: "backward" | "forward"): number {
  if (index <= 0) return 0;
  if (index >= text.length) return text.length;
  if (isLowSurrogate(text.charCodeAt(index)) && isHighSurrogate(text.charCodeAt(index - 1))) {
    return direction === "backward" ? index - 1 : index + 1;
  }
  return index;
}

function findChunkEnd(text: string, start: number, minEnd: number, maxEnd: number): number {
  if (maxEnd >= text.length) return text.length;

  const window = text.slice(minEnd, maxEnd);

  // 1. Prefer paragraph break (\n\n)
  const paraIdx = window.lastIndexOf("\n\n");
  if (paraIdx !== -1 && minEnd + paraIdx > start) {
    return alignCodePoint(text, minEnd + paraIdx + 2, "backward");
  }

  // 2. Prefer sentence boundary (. ! ? followed by whitespace, CJK 。！？, Hindi ।, Arabic ؟ ۔, Khmer ។, Burmese ။)
  const sentenceSlice = text.slice(minEnd, Math.min(text.length, maxEnd + 1));
  let lastSentenceEnd = -1;
  for (const match of sentenceSlice.matchAll(/(?:[.!?]+["'”’)\]]*\s+|[。！？।॥؟۔។။]+["'”’)\]]*\s*)/gu)) {
    const matchIndex = match.index ?? 0;
    const punctEnd = minEnd + matchIndex + match[0].trimEnd().length;
    const fullEnd = minEnd + matchIndex + match[0].length;
    if (punctEnd <= maxEnd && punctEnd > start) {
      lastSentenceEnd = Math.min(fullEnd, maxEnd);
    }
  }
  if (lastSentenceEnd !== -1) {
    return alignCodePoint(text, lastSentenceEnd, "backward");
  }

  // 3. Prefer single newline break (\n)
  const nlIdx = window.lastIndexOf("\n");
  if (nlIdx !== -1 && minEnd + nlIdx > start) {
    return alignCodePoint(text, minEnd + nlIdx + 1, "backward");
  }

  // 4. Fall back to clause punctuation or whitespace within [minEnd, maxEnd]
  for (let i = maxEnd; i > minEnd; i--) {
    const ch = text[i - 1];
    if (ch && (/\s/u.test(ch) || /[、，；：,;]/u.test(ch))) {
      return alignCodePoint(text, i, "backward");
    }
  }

  // 5. Fall back to an earlier word boundary if available, otherwise hard Unicode-safe cut
  const earlierSpace = text.lastIndexOf(" ", maxEnd);
  if (earlierSpace > start + Math.floor((maxEnd - start) * 0.25)) {
    return alignCodePoint(text, earlierSpace, "backward");
  }

  return alignCodePoint(text, maxEnd, "backward");
}

/**
 * Pure sentence-aware, Unicode-safe text chunker.
 * Normalizes NFC, collapses excessive whitespace while preserving paragraph/line breaks,
 * and produces ~900-char chunks with ~100-char overlap without splitting surrogate pairs.
 */
export function chunkText(rawText: string, opts?: ChunkOptions): string[] {
  const cleaned = rawText
    .replace(/^\uFEFF/, "")
    .replace(/\u0000/g, "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!cleaned) return [];

  const targetChars = Math.max(50, opts?.targetChars ?? 900);
  const minBreakChars = Math.min(
    targetChars,
    Math.max(1, opts?.minBreakChars ?? Math.floor(targetChars * 0.55)),
  );
  const overlapChars = Math.min(
    Math.max(0, opts?.overlapChars ?? 100),
    Math.floor(targetChars / 2),
  );

  const chunks: string[] = [];
  let start = 0;

  while (start < cleaned.length) {
    while (start < cleaned.length && /\s/u.test(cleaned[start]!)) {
      start++;
    }
    if (start >= cleaned.length) break;

    if (cleaned.length - start <= targetChars) {
      const tail = cleaned.slice(start).trim();
      if (tail) chunks.push(tail);
      break;
    }

    const maxEnd = alignCodePoint(cleaned, Math.min(cleaned.length, start + targetChars), "backward");
    const minEnd = alignCodePoint(cleaned, Math.min(maxEnd, start + minBreakChars), "backward");
    let end = findChunkEnd(cleaned, start, minEnd, maxEnd);
    if (end <= start) {
      end = alignCodePoint(cleaned, Math.min(cleaned.length, start + targetChars), "forward");
    }

    const piece = cleaned.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= cleaned.length) break;

    if (overlapChars <= 0) {
      start = end;
      continue;
    }

    let nextStart = alignCodePoint(cleaned, Math.max(start + 1, end - overlapChars), "forward");
    if (
      nextStart > start + 1 &&
      nextStart < end &&
      !/\s/u.test(cleaned[nextStart - 1]!) &&
      !/\s/u.test(cleaned[nextStart]!) &&
      !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(cleaned[nextStart]!)
    ) {
      const snapLimit = Math.min(end, nextStart + Math.max(20, Math.floor(overlapChars * 0.4)));
      let ws = nextStart;
      while (ws < snapLimit && !/\s/u.test(cleaned[ws]!)) ws++;
      if (ws < snapLimit) {
        nextStart = alignCodePoint(cleaned, ws + 1, "forward");
      }
    }

    if (nextStart <= start) {
      nextStart = alignCodePoint(cleaned, start + 1, "forward");
    }
    start = nextStart;
  }

  return chunks;
}

/** PDF pages → chunks that each carry their 1-based page number (M6-04). */
export function chunkPages(pages: readonly string[]): Pick<ParsedMaterial, "chunks" | "meta"> {
  const chunks: string[] = [];
  const meta: ChunkPlace[] = [];
  pages.forEach((text, i) => chunkText(text ?? "").forEach((chunk) => {
    chunks.push(chunk);
    meta.push({ page: i + 1 });
  }));
  return { chunks, meta };
}

/** Consecutive timed segments merged into ~targetChars chunks keeping the first start and the last end (M6-04). */
export function chunkTimed(segments: readonly TimedText[], targetChars = 900): Pick<ParsedMaterial, "chunks" | "meta"> {
  const chunks: string[] = [];
  const meta: ChunkPlace[] = [];
  let text = "";
  let start = 0;
  let end = 0;
  const flush = () => {
    if (text) {
      chunks.push(text);
      meta.push({ start_ms: start, end_ms: end });
    }
    text = "";
  };
  for (const segment of segments) {
    const line = segment.text.normalize("NFC").replace(/\s+/g, " ").trim();
    if (!line) continue;
    if (text && text.length + 1 + line.length > targetChars) flush();
    if (!text) {
      start = segment.start_ms;
      end = segment.start_ms;
    }
    text = text ? `${text} ${line}` : line;
    end = Math.max(end, segment.end_ms);
  }
  flush();
  return { chunks, meta };
}

// Bounded, and tags below never span another "<": a long run of digits or "<" must not take quadratic time.
const CUE_TIME = /(?:(?<!\d)(\d{1,3}):)?(\d{1,2}):(\d{2})[.,](\d{3})/;
function cueMs(value: string): number | null {
  const match = value.match(CUE_TIME);
  if (!match) return null;
  const [, hours = "0", minutes, seconds, millis] = match;
  return ((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000 + Number(millis);
}

/** WebVTT / SRT cues → timed text (M6-04). Headers, cue numbers, NOTE blocks and styling tags are dropped. */
export function parseCues(raw: string): TimedText[] {
  const cues: TimedText[] = [];
  for (const block of raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const lines = block.split("\n");
    const at = lines.findIndex((line) => line.includes("-->"));
    if (at < 0) continue;
    const [from, to] = lines[at].split("-->").map(cueMs);
    if (from === null || to === null || from === undefined || to === undefined) continue;
    const text = lines.slice(at + 1).join(" ").replace(/<[^<>]*>|\{[^{}]*\}/g, "").trim();
    if (text) cues.push({ start_ms: from, end_ms: Math.max(from, to), text });
  }
  return cues;
}

const MAX_TEXT = 1_000_000;
/** The upload route has 60 s for reading, storing and embedding. */
const MAX_PDF_MS = 20_000;
const MAX_PDF_PAGES = 5000;
const MAX_BROKEN_PAGES = 20;

/** pdf-parse's default page text (a newline when the baseline moves), kept per page for citations. */
async function pdfPages(data: Uint8Array): Promise<string[]> {
  const pages: string[] = [];
  let length = 0;
  let broken = 0;
  const stopAt = Date.now() + MAX_PDF_MS;
  // pdf.js itself, not pdf-parse's loop: that one looks up every declared page with no time limit and hides the failures.
  const pdfjs = (await import("pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js")).default;
  pdfjs.disableWorker = true;
  const doc = await pdfjs.getDocument(data);
  try {
    if (doc.numPages > MAX_PDF_PAGES) throw new HttpError(413, vi.serverErrors.parseTooLong); // a tiny file can declare millions
    for (let number = 1; number <= doc.numPages; number++) {
      // Many pages can share one compressed stream.
      // shortcut: one huge stream on a single page still runs to its end; parse in a worker with a time limit if that is abused.
      if (length > MAX_TEXT || Date.now() > stopAt) throw new HttpError(413, vi.serverErrors.parseTooLong);
      let text = "";
      let lastY: number | undefined;
      let endX = 0;
      try {
        const page = await doc.getPage(number);
        for (const item of (await page.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false })).items) {
          const [size, , , , x, y] = item.transform;
          // Columns on one line ("A. goes   B. went") are separate items with no space character between them.
          const apart = x - endX > Math.abs(size) / 5 ? " " : "";
          text += lastY === undefined ? item.str : lastY === y ? apart + item.str : "\n" + item.str;
          lastY = y;
          endX = x + (item.width ?? 0);
        }
      } catch (error) {
        // A few damaged pages are left empty; a file made of them is not a document, and each lookup can walk the whole file.
        if (++broken > MAX_BROKEN_PAGES) throw error;
      }
      pages.push(text);
      length += text.length;
    }
  } finally {
    void doc.destroy();
  }
  return pages;
}

/** Text files as people save them: UTF-8, or UTF-16 from Notepad ("Unicode"). Anything else is refused, not stored as junk. */
function decodeText(buffer: Buffer): string {
  const encoding = buffer[0] === 0xff && buffer[1] === 0xfe ? "utf-16le" : buffer[0] === 0xfe && buffer[1] === 0xff ? "utf-16be" : "utf-8";
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(buffer);
  } catch {
    throw new HttpError(422, vi.serverErrors.parseUnreadable);
  }
}

function checkLength(text: string) {
  if (text.length > MAX_TEXT) throw new HttpError(413, vi.serverErrors.parseTooLong);
}

const clean = (text: string) => text.replace(/^\uFEFF/, "").replace(/\u0000/g, "").normalize("NFC");

/** Text of each page (Uint8Array on purpose: this pdf.js fails on small files given as a Buffer); the caller has checked the file size. */
export async function readPdf(file: File): Promise<string[]> {
  let pages: string[];
  try {
    pages = (await pdfPages(new Uint8Array(await file.arrayBuffer()))).map(clean);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(422, vi.serverErrors.parseUnreadable);
  }
  checkLength(pages.join("\n\n"));
  return pages;
}

const MAX_UNZIPPED_BYTES = 64 * 1024 * 1024;
/** Tags and attributes become objects in memory (about 0.5 KB each); a long real document has some 300,000. */
const MAX_XML_MARKS = 400_000;

/** Words and quotes: the XML parser also makes an object for each attribute without a value (`<p a b c>`). */
const MAX_XML_GAPS = 1_500_000;

/**
 * The docx as mammoth reads it. Every part is unpacked and measured here when mammoth asks for it, so nothing reaches its
 * XML parser unmeasured: a 300 KB file can hold enough tags to crash the server, and one part can be asked for many times.
 */
function openDocx(zip: Buffer) {
  const end = zip.lastIndexOf("PK\x05\x06", undefined, "latin1");
  if (end < 0) throw new Error("not a zip");
  const parts = new Map<string, number>();
  for (let at = zip.readUInt32LE(end + 16); at < end && zip.readUInt32LE(at) === 0x02014b50;) {
    const nameEnd = at + 46 + zip.readUInt16LE(at + 28);
    parts.set(zip.toString("utf8", at + 46, nameEnd), at);
    at = nameEnd + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  let [total, marks, gaps] = [0, 0, 0];
  return {
    exists: (name: string) => parts.has(name),
    read: async (name: string) => {
      const at = parts.get(name)!;
      const [method, packed, header] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt32LE(at + 42)];
      const start = header + 30 + zip.readUInt16LE(header + 26) + zip.readUInt16LE(header + 28);
      const raw = zip.subarray(start, start + packed);
      // Throws past the limit, whatever size the entry declares.
      const data = method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: MAX_UNZIPPED_BYTES - total + 1 });
      total += data.length;
      let before = 0;
      for (const byte of data) {
        if (byte === 0x3c || byte === 0x3d) marks++; // < =
        // Whatever ends an attribute name there: a run of characters up to the space, a quote, or U+0080 (C2 80).
        else if (byte <= 0x20 ? before > 0x20 : byte === 0x22 || byte === 0x27 || (byte === 0x80 && before === 0xc2)) gaps++;
        before = byte;
      }
      if (total > MAX_UNZIPPED_BYTES || marks > MAX_XML_MARKS || gaps > MAX_XML_GAPS) throw new HttpError(413, vi.serverErrors.parseTooLong);
      return data.toString("utf8");
    },
  };
}

export async function parseDocument(file: File, opts?: { groupId?: string }): Promise<ParsedMaterial> {
  if (!file.size) throw new HttpError(422, vi.serverErrors.parseNoText);
  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new HttpError(413, vi.serverErrors.parseTooLarge);
  }
  const rawExt = file.name.includes(".") ? file.name.split(".").pop()?.toLowerCase() : undefined;
  const ext = SUPPORTED_EXTS.find((supported) => supported === rawExt);
  if (!ext) throw new HttpError(415, vi.serverErrors.parseUnsupported);

  if (ext === "mp3" || ext === "wav") {
    // Transcribed once here; students get the text chunks with timestamps, never a new STT call.
    if (!sttModel()) throw new HttpError(422, vi.serverErrors.sttOff);
    const result = await transcribe(file, file.name, opts?.groupId ? { groupId: opts.groupId } : undefined);
    if (!result) throw new HttpError(502, vi.serverErrors.sttFailed);
    const { chunks, meta } = chunkTimed(result.segments);
    if (!chunks.length) throw new HttpError(422, vi.serverErrors.parseNoText);
    const lastEnd = meta.at(-1)?.end_ms ?? 0;
    return { chunks, meta, ext, kind: "audio", durationSeconds: result.durationSeconds ?? Math.round(lastEnd / 1000) };
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  if (ext === "vtt" || ext === "srt") {
    const raw = clean(decodeText(buffer));
    checkLength(raw);
    const { chunks, meta } = chunkTimed(parseCues(raw));
    if (!chunks.length) throw new HttpError(422, vi.serverErrors.parseNoText);
    return { chunks, meta, ext, kind: "transcript", durationSeconds: Math.round((meta.at(-1)?.end_ms ?? 0) / 1000) };
  }

  if (ext === "pdf") {
    const pages = await readPdf(file);
    const { chunks, meta } = chunkPages(pages);
    if (!chunks.length) throw new HttpError(422, vi.serverErrors.parseNoText);
    return { chunks, meta, ext, kind: "document", durationSeconds: null };
  }

  let content: string;
  try {
    // `file` is mammoth's own way in for an opened zip (lib/unzip.js); its types leave it out.
    content = ext === "docx" ? (await mammoth.extractRawText({ file: openDocx(buffer) } as unknown as { buffer: Buffer })).value : decodeText(buffer);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(422, vi.serverErrors.parseUnreadable);
  }
  const sanitized = clean(content);
  checkLength(sanitized);
  const chunks = chunkText(sanitized);
  if (!chunks.length) {
    throw new HttpError(422, vi.serverErrors.parseNoText);
  }
  return { chunks, meta: chunks.map(() => ({})), ext, kind: "document", durationSeconds: null };
}
