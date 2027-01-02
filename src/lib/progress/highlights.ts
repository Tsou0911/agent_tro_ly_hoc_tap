/** M9-03: highlighted ranges in a reading passage, as UTF-16 offsets of its text. Pure code; stored in the browser only. */
export const COLORS = ["yellow", "green", "pink"] as const;
export type Color = (typeof COLORS)[number];
export type Highlight = { start: number; end: number; color: Color };
export const MAX_HIGHLIGHTS = 200;

/** Adds a range; where it overlaps an old one the new colour wins, and the same colour grows into one range. A full list stays as it is. */
export function addHighlight(list: Highlight[], next: Highlight): Highlight[] {
  if (next.end <= next.start) return list;
  let { start, end } = next;
  const rest: Highlight[] = [];
  for (const old of list) {
    if (old.end <= next.start || old.start >= next.end) rest.push(old);
    else if (old.color === next.color) {
      start = Math.min(start, old.start);
      end = Math.max(end, old.end);
    } else {
      if (old.start < next.start) rest.push({ ...old, end: next.start });
      if (old.end > next.end) rest.push({ ...old, start: next.end });
    }
  }
  const result = [...rest, { start, end, color: next.color }].sort((a, b) => a.start - b.start);
  return result.length > MAX_HIGHLIGHTS ? list : result;
}

/** Removes the range that holds position `at`. */
export function removeHighlight(list: Highlight[], at: number): Highlight[] {
  return list.filter(({ start, end }) => at < start || at >= end);
}

/** From localStorage: anything malformed, out of range, or saved for a text of another length gives an empty list. */
export function parseHighlights(raw: string | null, textLength: number): Highlight[] {
  try {
    const saved = JSON.parse(raw ?? "null") as { len?: unknown; items?: unknown } | null;
    if (saved?.len !== textLength || !Array.isArray(saved.items) || saved.items.length > MAX_HIGHLIGHTS) return [];
    let last = 0;
    return saved.items.map(({ start, end, color }: Highlight) => {
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < last || end <= start || end > textLength || !COLORS.includes(color)) throw new Error("bad range");
      last = end;
      return { start, end, color };
    });
  } catch {
    return [];
  }
}

export const serializeHighlights = (list: Highlight[], textLength: number) => JSON.stringify({ len: textLength, items: list });

/** Cuts the text into plain and coloured pieces; joined together they are the text. */
export function segments(text: string, list: Highlight[]): { text: string; color?: Color; start: number }[] {
  const pieces: { text: string; color?: Color; start: number }[] = [];
  let at = 0;
  for (const { start, end, color } of list) {
    if (start > at) pieces.push({ text: text.slice(at, start), start: at });
    pieces.push({ text: text.slice(start, end), color, start });
    at = end;
  }
  if (at < text.length) pieces.push({ text: text.slice(at), start: at });
  return pieces;
}

/** A selection without the spaces around it and never through the middle of an emoji or a rare Han character; null when empty. */
export function trimRange(text: string, start: number, end: number): { start: number; end: number } | null {
  if (/[\uDC00-\uDFFF]/.test(text[start] ?? "") && start > 0) start -= 1;
  if (/[\uD800-\uDBFF]/.test(text[end - 1] ?? "") && end < text.length) end += 1;
  while (start < end && /\s/u.test(text[start])) start += 1;
  while (end > start && /\s/u.test(text[end - 1])) end -= 1;
  return end > start ? { start, end } : null;
}

/** The part of `text` a browser selection covers, when it lies inside `box` (whose text content is `text`). */
export function rangeWithin(box: Node, range: Range, text: string): { start: number; end: number } | null {
  if (range.collapsed || !box.contains(range.commonAncestorContainer)) return null;
  const before = document.createRange();
  before.selectNodeContents(box);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;
  return trimRange(text, start, start + range.toString().length);
}

/** First occurrence of `term` (any case) that touches no highlight yet, for marking with the keyboard. */
export function findUnmarked(text: string, list: Highlight[], term: string): { start: number; end: number } | null {
  if (!term.trim()) return null;
  for (const match of text.matchAll(new RegExp(term.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu"))) {
    const [start, end] = [match.index, match.index + match[0].length];
    if (!list.some((mark) => mark.start < end && mark.end > start)) return { start, end };
  }
  return null;
}
