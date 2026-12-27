export interface PinnedAiLog {
  start: number
  end: number
  quote: string
  question: string
  answer: string
  updatedAt: string
}

export const MAX_PINNED_LOGS = 50
export const MAX_LOG_ANSWER_CHARS = 3000
export const MAX_LOG_QUOTE_CHARS = 300

export function pinnedLogsKey(userId: string, source: string, part: number): string {
  return `lc:hl-ai:${userId}:${source}:${part}`
}

export function normalizePhrase(raw: string): string {
  return raw.replace(/\s+/gu, " ").trim().toLowerCase()
}

export function parsePinnedLogs(raw: string | null): PinnedAiLog[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const out: PinnedAiLog[] = []
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue
      const r = item as Record<string, unknown>
      if (
        typeof r.start === "number" &&
        typeof r.end === "number" &&
        r.end > r.start &&
        r.start >= 0 &&
        typeof r.quote === "string" &&
        typeof r.answer === "string" &&
        r.answer.trim().length > 0
      ) {
        out.push({
          start: Math.floor(r.start),
          end: Math.floor(r.end),
          quote: r.quote.slice(0, MAX_LOG_QUOTE_CHARS),
          question: typeof r.question === "string" ? r.question.slice(0, 500) : "",
          answer: r.answer.slice(0, MAX_LOG_ANSWER_CHARS),
          updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : new Date(0).toISOString(),
        })
      }
      if (out.length >= MAX_PINNED_LOGS) break
    }
    return out
  } catch {
    return []
  }
}

export function serializePinnedLogs(logs: PinnedAiLog[]): string {
  return JSON.stringify(logs.slice(0, MAX_PINNED_LOGS))
}

export function findPinnedLog(
  logs: PinnedAiLog[],
  range: { start: number; end: number },
  quote?: string,
): PinnedAiLog | null {
  const exact = logs.find(l => l.start === range.start && l.end === range.end)
  if (exact) return exact
  const overlap = logs.find(l => l.start < range.end && l.end > range.start)
  if (overlap) return overlap
  if (quote) {
    const norm = normalizePhrase(quote)
    if (norm) {
      const byQuote = logs.find(l => normalizePhrase(l.quote) === norm)
      if (byQuote) return byQuote
    }
  }
  return null
}

/** False when the text at that place is no longer what was asked about (other pasted text, edited material). */
export function logMatchesText(log: PinnedAiLog, text: string): boolean {
  const at = text.slice(log.start, log.end).replace(/\s+/gu, " ").trim().slice(0, MAX_LOG_QUOTE_CHARS)
  return normalizePhrase(at) === normalizePhrase(log.quote)
}

export function upsertPinnedLog(logs: PinnedAiLog[], entry: PinnedAiLog): PinnedAiLog[] {
  const norm = normalizePhrase(entry.quote)
  const sanitized: PinnedAiLog = {
    start: Math.max(0, Math.floor(entry.start)),
    end: Math.max(Math.floor(entry.start) + 1, Math.floor(entry.end)),
    quote: entry.quote.replace(/\s+/gu, " ").trim().slice(0, MAX_LOG_QUOTE_CHARS),
    question: entry.question.trim().slice(0, 500),
    answer: entry.answer.trim().slice(0, MAX_LOG_ANSWER_CHARS),
    updatedAt: entry.updatedAt,
  }
  const rest = logs.filter(
    l => !(l.start < sanitized.end && l.end > sanitized.start) && (!norm || normalizePhrase(l.quote) !== norm),
  )
  return [sanitized, ...rest].slice(0, MAX_PINNED_LOGS)
}

export function removePinnedLog(logs: PinnedAiLog[], range: { start: number; end: number }): PinnedAiLog[] {
  return logs.filter(l => !(l.start < range.end && l.end > range.start))
}

export function matchTierZeroKeywords<T extends { term: string; meaning_vi: string }>(
  quote: string,
  keywords: T[],
  limit = 5,
): T[] {
  const normQuote = normalizePhrase(quote)
  if (!normQuote) return []
  const matched: T[] = []
  for (const kw of keywords) {
    const normTerm = normalizePhrase(kw.term)
    if (!normTerm) continue
    if (normQuote.includes(normTerm) || (normQuote.length >= 2 && normTerm.includes(normQuote))) {
      matched.push(kw)
      if (matched.length >= limit) break
    }
  }
  return matched
}

export function clampPopoverPosition(
  sel: { top: number; bottom: number; left: number; width: number },
  box: { top: number; left: number; width: number; height: number },
  popoverWidth = 280,
  popoverHeight = 52,
): { top: number; left: number } {
  const effectiveWidth = Math.min(popoverWidth, Math.max(120, box.width - 16))
  const desiredTop = sel.top - box.top - popoverHeight - 8
  const top = desiredTop >= 4 ? desiredTop : Math.max(4, sel.bottom - box.top + 8)
  const center = sel.left - box.left + sel.width / 2
  const maxLeft = Math.max(8, box.width - effectiveWidth - 8)
  const left = Math.min(maxLeft, Math.max(8, Math.round(center - effectiveWidth / 2)))
  return { top: Math.round(top), left }
}
