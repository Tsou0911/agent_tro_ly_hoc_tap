import "server-only";
import mammoth from "mammoth";
import { HttpError } from "../api";

export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;

export type SupportedMaterialExt = "pdf" | "docx" | "txt" | "md";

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

  // 2. Prefer sentence boundary (. ! ? followed by whitespace, or CJK 。！？)
  const sentenceSlice = text.slice(minEnd, Math.min(text.length, maxEnd + 1));
  let lastSentenceEnd = -1;
  for (const match of sentenceSlice.matchAll(/(?:[.!?]+["'”’)\]]*\s+|[。！？]+["'”’)\]]*\s*)/gu)) {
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

export async function parseDocument(file: File): Promise<{ chunks: string[]; ext: SupportedMaterialExt }> {
  if (!file.size || file.size > MAX_DOCUMENT_BYTES) {
    throw new HttpError(413, "Hãy chọn tài liệu nhỏ hơn hoặc bằng 4 MiB.");
  }
  const rawExt = file.name.includes(".") ? file.name.split(".").pop()?.toLowerCase() : undefined;
  if (rawExt !== "pdf" && rawExt !== "docx" && rawExt !== "txt" && rawExt !== "md") {
    throw new HttpError(415, "Chỉ hỗ trợ tệp PDF có văn bản, DOCX, TXT hoặc MD.");
  }
  const ext: SupportedMaterialExt = rawExt;
  const buffer = Buffer.from(await file.arrayBuffer());
  let content: string;
  try {
    if (ext === "pdf") {
      // Import the parser entry directly to avoid pdf-parse v1's CLI sample-file branch.
      const parse = (await import("pdf-parse/lib/pdf-parse.js")).default;
      content = (await parse(buffer)).text;
    } else if (ext === "docx") {
      content = (await mammoth.extractRawText({ buffer })).value;
    } else {
      content = buffer.toString("utf8").replace(/^\uFEFF/, "").replace(/\u0000/g, "");
    }
  } catch {
    throw new HttpError(422, "Không đọc được tài liệu. Hãy kiểm tra định dạng hoặc mật khẩu của tệp.");
  }

  const sanitized = content.replace(/^\uFEFF/, "").replace(/\u0000/g, "").normalize("NFC");
  if (sanitized.length > 1_000_000) {
    throw new HttpError(413, "Văn bản quá dài. Hãy chia tài liệu thành các phần nhỏ hơn.");
  }

  const chunks = chunkText(sanitized);
  if (!chunks.length) {
    throw new HttpError(422, "Tệp không có lớp văn bản. Hãy tải bản PDF có thể chọn chữ, DOCX, TXT hoặc MD.");
  }

  return { chunks, ext };
}
