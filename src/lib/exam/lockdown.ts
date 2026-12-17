import type { ExamEventType } from '@/types/database'

/** M8-02/M8-04: events the exam page may report. ip_change, device_change and parallel_session come only from the server. */
export const CLIENT_EVENT_TYPES = [
  'heartbeat', 'visibility_hidden', 'blur', 'fullscreen_exit', 'copy', 'paste', 'cut', 'contextmenu', 'devtools_key', 'print_key',
  'text_injection',
] as const satisfies readonly ExamEventType[]
export type ClientEventType = (typeof CLIENT_EVENT_TYPES)[number]
export type ClientEvent = { seq: number; type: ClientEventType; client_at: string; meta?: Record<string, string> }
/** Most events per POST /api/exam/telemetry (record_exam_events refuses more). */
export const MAX_BATCH = 50
/** TEXT_INJECTION (PLATFORM_DESIGN §3.3): a textarea grows by this many characters in one input event while paste is blocked. */
export const INJECTION_MIN_CHARS = 40

/**
 * Numbers events after the session's last stored seq (the start response's last_seq), so a reload continues the series
 * and a retried batch keeps its numbers (the server stores each seq once).
 */
export class EventBuffer {
  private queue: ClientEvent[] = []
  constructor(private seq: number) {}

  push(type: ClientEventType, meta?: Record<string, string>, now = new Date()) {
    this.queue.push({ seq: ++this.seq, type, client_at: now.toISOString(), ...(meta && { meta }) })
  }
  /** The oldest events, at most MAX_BATCH, removed from the queue until putBack. */
  take() {
    return this.queue.splice(0, MAX_BATCH)
  }
  /** A failed send goes back in front, same seq numbers. */
  putBack(events: ClientEvent[]) {
    this.queue.unshift(...events)
  }
  get size() {
    return this.queue.length
  }
}

type KeyInfo = { key: string; code?: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }

/**
 * Best-effort: DevTools (F12, Ctrl+Shift+I/J/C, Cmd+Option+I/J/C, view source Ctrl+U / Cmd+Option+U) and print
 * (PrintScreen, Ctrl/Cmd+P). Letters by physical key (code), because Option changes e.key on a Mac.
 */
export function blockedKey(e: KeyInfo): 'devtools_key' | 'print_key' | null {
  const key = e.key.toUpperCase()
  if (key === 'PRINTSCREEN') return 'print_key'
  if (key === 'F12') return 'devtools_key'
  if (!e.ctrlKey && !e.metaKey) return null
  // AltGr reports Ctrl+Alt on Windows and types characters (ć, €, @): never block it. Alt then only pairs with Cmd.
  if (e.altKey && !e.metaKey) return null
  const letter = e.code?.startsWith('Key') ? e.code.slice(3) : key
  if (letter === 'P' && !e.altKey) return 'print_key'
  if (letter === 'U' || ((e.shiftKey || e.altKey) && ['I', 'J', 'C'].includes(letter))) return 'devtools_key'
  return null
}
