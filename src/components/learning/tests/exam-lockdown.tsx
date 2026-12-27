"use client"
import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { blockedKey, EventBuffer, INJECTION_MIN_CHARS, type ClientEventType } from "@/lib/exam/lockdown"
import { vi } from "@/lib/i18n/vi"
import type { ExamTelemetryResult } from "@/types/database"

const L = vi.lockdown
const FLUSH_MS = 5_000
const HEARTBEAT_MS = 30_000
const AWAY_MIN_MS = 2_000
type Session = { id: string; last_seq?: number }
type Policy = "log" | "warn" | "lock" | "submit"

/** ExamAttempt calls this with the start response's session (id, last_seq) once the exam is open. Null outside a lockdown. */
export const ExamStartedContext = createContext<((session: Session) => void) | null>(null)

const editable = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA")

function enterFullscreen() {
  document.documentElement.requestFullscreen?.().catch(() => { /* Refused without a click: the banner button asks again. */ })
}

/**
 * M8-02: web lockdown around a proctored exam (tests.lockdown <> 'off'). Best-effort only: blocks clipboard, context menu,
 * selection outside answer fields, drag and drop, DevTools/print keys; reports them, leaving the page for ≥ 2 s (a reload
 * hides it for less, so it is not a violation), fullscreen exits and text injected into a textarea (≥ 40 characters in
 * one input event, though paste is blocked) to /api/exam/telemetry (M8-04) every 5 s, with a heartbeat every 30 s and a
 * keepalive send on pagehide. Shows what the server's violation policy decided.
 */
export function ExamLockdown({ policy, children }: { policy: Policy; children: ReactNode }) {
  const router = useRouter()
  const [session, setSession] = useState<Session | null>(null)
  const [result, setResult] = useState<ExamTelemetryResult | null>(null)
  const [fullscreen, setFullscreen] = useState(true)
  const start = useCallback((s: Session) => setSession(s), [])
  // One numbering per session, also when the effect below runs again (React StrictMode): reused seqs look like a second tab.
  const buffer = useMemo(() => session && new EventBuffer(session.last_seq ?? 0), [session])
  // Only on leaving the page (submitted, navigated away), not on an effect re-run.
  useEffect(() => () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => { /* Already left. */ }) }, [])

  useEffect(() => {
    if (!session || !buffer) return
    const id = session.id
    let stopped = false
    let sending = false
    let away: { type: ClientEventType; since: Date; counted?: boolean } | null = null
    const lengths = new WeakMap<HTMLTextAreaElement, number>()
    let wasFullscreen = Boolean(document.fullscreenElement)
    setFullscreen(!document.fullscreenEnabled || wasFullscreen)

    const flush = async (keepalive = false) => {
      if (stopped || buffer.size === 0 || (sending && !keepalive)) return
      sending = true
      const events = buffer.take()
      try {
        const res = await fetch("/api/exam/telemetry", {
          method: "POST", headers: { "Content-Type": "application/json" }, keepalive,
          body: JSON.stringify({ session_id: id, events }),
        })
        if (res.ok) {
          const answer: ExamTelemetryResult = await res.json()
          if (answer.action !== "none") setResult(answer)
          if (answer.action === "locked" || answer.action === "submitted") stopped = true
          if (answer.action === "submitted") router.refresh()
        } else if (res.status === 401 || res.status === 429 || res.status >= 500) buffer.putBack(events)
        else stopped = true // 400 closed/expired, 403 consent or foreign session: a retry cannot succeed.
      } catch {
        buffer.putBack(events) // Offline: the same seq numbers go again next time.
      } finally {
        sending = false
      }
    }
    // One violation per time away (blur and hidden fire together), once it has lasted AWAY_MIN_MS.
    const leave = (type: ClientEventType) => { away ??= { type, since: new Date() } }
    const countAway = () => {
      if (!away || away.counted || Date.now() - away.since.getTime() < AWAY_MIN_MS) return
      buffer.push(away.type, { away_ms: String(Date.now() - away.since.getTime()) }, away.since) // FOCUS_TIME (M8-05)
      away.counted = true
    }
    const back = () => {
      if (document.hidden || !document.hasFocus()) return
      countAway()
      away = null
    }
    const deny = (type: ClientEventType) => (e: Event) => { e.preventDefault(); buffer.push(type) }
    const onDocument: [string, (e: Event) => void][] = [
      ["copy", deny("copy")], ["cut", deny("cut")], ["paste", deny("paste")], ["contextmenu", deny("contextmenu")],
      ["selectstart", e => { if (!editable(e.target)) e.preventDefault() }],
      ["dragstart", e => e.preventDefault()], ["drop", e => e.preventDefault()],
      ["keydown", e => {
        const key = e as KeyboardEvent
        const type = blockedKey(key)
        if (!type || key.key === "PrintScreen") return
        key.preventDefault()
        if (!key.repeat) buffer.push(type, { key: key.key })
      }],
      // Windows hands PrintScreen to the OS on keydown; only keyup reaches the page.
      ["keyup", e => { if ((e as KeyboardEvent).key === "PrintScreen") buffer.push("print_key", { key: "PrintScreen" }) }],
      ["focusin", e => { if (e.target instanceof HTMLTextAreaElement) lengths.set(e.target, e.target.value.length) }],
      ["input", e => {
        const area = e.target
        if (!(area instanceof HTMLTextAreaElement)) return
        const grew = area.value.length - (lengths.get(area) ?? area.value.length)
        lengths.set(area, area.value.length)
        // Undo/redo may restore a long passage the student typed; an extension's synthetic event has no inputType.
        if (grew >= INJECTION_MIN_CHARS && !(e as InputEvent).inputType?.startsWith("history")) {
          buffer.push("text_injection", { added: String(grew) })
        }
      }],
      ["visibilitychange", () => (document.hidden ? leave("visibility_hidden") : back())],
      ["fullscreenchange", () => {
        const now = Boolean(document.fullscreenElement)
        if (wasFullscreen && !now) buffer.push("fullscreen_exit")
        wasFullscreen = now
        setFullscreen(now)
      }],
    ]
    const onWindow: [string, (e: Event) => void][] = [
      ["blur", () => leave("blur")], ["focus", back], ["pagehide", () => { countAway(); void flush(true) }],
    ]
    for (const [name, handler] of onDocument) document.addEventListener(name, handler)
    for (const [name, handler] of onWindow) window.addEventListener(name, handler)
    buffer.push("heartbeat")
    void flush()
    const flushTimer = setInterval(() => { countAway(); void flush() }, FLUSH_MS)
    const heartbeatTimer = setInterval(() => buffer.push("heartbeat"), HEARTBEAT_MS)
    return () => {
      countAway()
      void flush(true) // A client-side navigation away fires no pagehide.
      stopped = true
      clearInterval(flushTimer)
      clearInterval(heartbeatTimer)
      for (const [name, handler] of onDocument) document.removeEventListener(name, handler)
      for (const [name, handler] of onWindow) window.removeEventListener(name, handler)
    }
  }, [session, buffer, router])

  if (result?.action === "locked") return <p className="learn-msg" data-error="true" role="alert">{L.locked}</p>
  if (result?.action === "submitted") return <p className="learn-feedback" role="alert">{L.submitted}</p>
  return <ExamStartedContext.Provider value={start}>
    <p className="learn-subtle">{L.notice}</p>
    {session && !fullscreen && <div className="learn-msg" data-error="true" role="alert">
      <p>{L.fullscreenNeeded}</p>
      <div className="mt-2"><Button type="button" onClick={enterFullscreen}>{L.enterFullscreen}</Button></div>
    </div>}
    {result?.action === "warn" && <p className="learn-msg" data-error="true" role="alert">
      {L.warning(result.violations, result.max)}{policy === "lock" ? L.lockAt : policy === "submit" ? L.submitAt : ""}
    </p>}
    {/* The start button's click is the user gesture fullscreen needs; it may have expired once the start request returns. */}
    <div onClickCapture={e => { if (!session && e.target instanceof Element && e.target.closest("button")) enterFullscreen() }}>
      {children}
    </div>
  </ExamStartedContext.Provider>
}
