"use client"
import { useEffect, useRef, useState } from "react"
import { Cat, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { moodLines, type Mood } from "@/lib/progress/mood"
import type { WeakPoint } from "@/lib/progress/weak-points"
import { Notice, RequestError, request, Submit, useAction } from "./client"
import type { PinnedAiLog } from "./highlight-ai"
import { TutorChat } from "./tutor"

const t = vi.mewmew

export type MewmewContext =
  | { kind: "review"; attempt_id: string; question_id: string; number: number }
  | { kind: "practice"; session_id: string; mode: "listening" | "speaking" | "writing" | "reading"; topic: string; work: string; pasted?: string; material_id?: string; chunk_index?: number; keywords?: string[]; note?: string }
type Message = { role: "user" | "assistant"; content: string }
export type Hint = { id: string; body: string; material_id: string | null; question_id: string | null }
export type MewmewMemory = { explain_style: keyof typeof t.memory.styles; use_weak_points: boolean; weak_points: WeakPoint[] }
type Reply = { type: string; answer: string; question: string }

export interface PinnedSelection {
  quote: string
  savedLog: PinnedAiLog | null
  keywords: { id: string; term: string; meaning_vi: string }[]
  onClear: () => void
  onSaveReply: (question: string, answer: string) => void
}

const SHOWN_HINTS = 3

/** M9-02b: the teacher's own words, without an LLM call. `hints` come newest first through the student's RLS. */
export function Hints({ hints }: { hints: Hint[] }) {
  return hints.slice(0, SHOWN_HINTS).map(hint => <div key={hint.id} className="learn-quote"><strong>{vi.hints.label}</strong><p className="learn-wrap">{hint.body}</p></div>)
}

/** What names one conversation on the server; changing it opens another one. */
function conversation(context: MewmewContext): Record<string, string> {
  return context.kind === "review" ? { kind: "review", attempt_id: context.attempt_id, question_id: context.question_id }
    : { kind: "practice", mode: context.mode, session_id: context.session_id, ...(context.material_id && { material_id: context.material_id }) }
}

/**
 * M9-02a + Student V2: Unified study companion & class AI tutor beside the exercise/material.
 * Combines contextual Mewmew (with pinned highlight explanations) and class-wide TutorChat + Teacher escalation in one panel.
 * Rule 12: `locked` comes from the server, and a 423 closes the panel at once.
 */
export function Mewmew({ groupId, language, context, mood, locked, blocked, hints = [], memory, pinned = null, onLocked, asked = 0 }: {
  groupId: string; language?: string; context: MewmewContext | null; mood: Mood | null; locked: boolean; blocked?: string
  hints?: Hint[]
  memory?: MewmewMemory
  pinned?: PinnedSelection | null
  onLocked?: () => void
  /** Goes up on each "ask Mewmew" click: opens the panel and moves the student to it. */
  asked?: number
}) {
  const [open, setOpen] = useState(false)
  const [opened, setOpened] = useState(false) // once opened the chat stays mounted, so closing the panel loses nothing
  const [tab, setTab] = useState<"context" | "tutor">("context")
  const [tutorOpened, setTutorOpened] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const [lockedNow, setLockedNow] = useState(false)
  const a = vi.studentV2.assistant

  useEffect(() => { if (window.matchMedia("(min-width:1024px)").matches) setOpen(true) }, [])
  useEffect(() => { if (open) setOpened(true) }, [open])
  useEffect(() => {
    if (!asked) return
    setTab("context")
    setOpen(true)
    panel.current?.focus({ preventScroll: true })
    panel.current?.scrollIntoView({ block: window.matchMedia("(min-width:1024px)").matches ? "nearest" : "start" })
  }, [asked, opened])
  const closed = locked || lockedNow
  const lock = () => { setLockedNow(true); onLocked?.() }
  const key = context && new URLSearchParams({ group_id: groupId, ...conversation(context) }).toString()

  return <aside ref={panel} tabIndex={-1} className="mewmew" aria-label={t.panel}>
    {closed ? <p className="learn-subtle" role="status">{t.locked}</p> : <>
      {language && (
        <div role="tablist" aria-label={a.drawerLabel} className="class-tabs">
          <button type="button" role="tab" aria-selected={tab === "context"} onClick={() => { setTab("context"); setOpen(true) }}>
            <Cat size={16} aria-hidden="true" /> {a.tabContext}
          </button>
          <button type="button" role="tab" aria-selected={tab === "tutor"} onClick={() => { setTab("tutor"); setTutorOpened(true); setOpen(true) }}>
            <Sparkles size={16} aria-hidden="true" /> {a.tabClassTutor}
          </button>
        </div>
      )}

      {/* Hidden, not unmounted: an unsent message survives a look at the other tab. */}
      {tutorOpened && language && (
        <div className={tab === "tutor" ? "contents" : "hidden"}><TutorChat compact groupId={groupId} language={language} onLocked={lock} onAskMewmew={() => setTab("context")} /></div>
      )}
        <div className={tab === "tutor" && language ? "hidden" : "contents"}>
          {mood && moodLines(mood).length > 0 && <div className="learn-feedback" role="status">{moodLines(mood).map(line => <p key={line}>{line}</p>)}</div>}
          {/* In the review the hint also sits under its question; below 1024px that scrolls away, so it is repeated here. */}
          <div className={context?.kind === "review" ? "contents lg:hidden" : "contents"}><Hints hints={hints} /></div>
          <details className="learn-details" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
            <summary><Cat size={18} aria-hidden="true" className="mr-1 inline" />{t.name}</summary>
            {opened && (context && key ? <Chat key={key} query={key} groupId={groupId} context={context} blocked={blocked} pinned={pinned} onLocked={lock} />
              : <p className="learn-subtle">{t.pickQuestion}</p>)}
          </details>
          {memory && <MemorySettings groupId={groupId} memory={memory} onLocked={lock} />}
          {context?.kind === "review" && <p className="learn-subtle">{t.memory.reviewNote}</p>}
        </div>
    </>}
  </aside>
}

/** M9-02c: the student sees and controls what goes to the AI about them. */
function MemorySettings({ groupId, memory, onLocked }: { groupId: string; memory: MewmewMemory; onLocked: () => void }) {
  const op = useAction()
  const m = t.memory
  return <details className="learn-details"><summary>{m.heading}</summary>
    <form className="learn-form" onSubmit={e => {
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      void op.run(async () => {
        try {
          await request("mewmew/memory", { group_id: groupId, explain_style: data.get("explain_style"), use_weak_points: data.has("use_weak_points") }, "PUT")
        } catch (err) {
          if (err instanceof RequestError && err.code === "EXAM_LOCKED") onLocked()
          throw err
        }
      }, m.saved)
    }}>
      <p className="learn-subtle">{m.intro}</p>
      <label>{m.style}<select name="explain_style" defaultValue={memory.explain_style}>{Object.entries(m.styles).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label className="learn-choice"><input type="checkbox" name="use_weak_points" defaultChecked={memory.use_weak_points} />{m.use}</label>
      {memory.use_weak_points && (memory.weak_points.length
        ? <div><strong>{m.weak}</strong><ul>{memory.weak_points.map(p => <li key={p.question_type}>{m.point({ ...vi.tests.types, ...vi.tests.examTypes }[p.question_type], p.wrong, p.total, p.tests)}</li>)}</ul></div>
        : <p className="learn-subtle">{m.none}</p>)}
      {memory.use_weak_points && <p className="learn-subtle">{m.updated}</p>}
      <Submit pending={op.pending}>{m.save}</Submit>
      <Notice notice={op.notice} />
    </form>
  </details>
}

function Chat({ query, groupId, context, blocked, pinned, onLocked }: {
  query: string; groupId: string; context: MewmewContext; blocked?: string; pinned?: PinnedSelection | null; onLocked: () => void
}) {
  const op = useAction()
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState("")
  const [ready, setReady] = useState(false)
  const [historyError, setHistoryError] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  const lock = useRef(onLocked)
  const r = vi.studentV2.reader
  useEffect(() => { lock.current = onLocked })
  useEffect(() => {
    let live = true
    request<{ messages: Message[] }>(`mewmew?${query}`, undefined, "GET").then(body => { if (live) setMessages(body.messages) }, err => {
      if (!live) return
      if (err instanceof RequestError && err.code === "EXAM_LOCKED") lock.current()
      else setHistoryError(true)
    }).finally(() => { if (live) setReady(true) })
    return () => { live = false }
  }, [query])
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight }, [messages])

  function send(message: string, typed: boolean, saveToPin = false) {
    void op.run(async () => {
      try {
        const body = context.kind === "review" ? conversation(context) : context
        const reply = await request<Reply>("mewmew", { group_id: groupId, message, context: body })
        const fullReply = [reply.answer, reply.question].filter(Boolean).join("\n\n")
        setMessages(list => [...list, { role: "user", content: message }, { role: "assistant", content: fullReply }])
        // "Out of turns" or a refusal is no explanation: it must not replace a saved one.
        if (saveToPin && pinned && fullReply && reply.type === "answer") {
          pinned.onSaveReply(message, fullReply)
        }
        if (typed) setText("")
      } catch (err) {
        if (err instanceof RequestError && err.code === "EXAM_LOCKED") lock.current()
        throw err
      }
    }, "", false)
  }
  const quick = context.kind === "review" ? t.quickReview : t.quickPractice
  const off = op.pending || !ready || Boolean(blocked)

  return <div className="learn-form">
    {pinned && (
      <div className="learn-question" role="region" aria-label={r.pinnedHeading}>
        <div className="learn-row">
          <strong>{r.pinnedHeading}</strong>
          <Button type="button" size="sm" variant="outline" onClick={pinned.onClear}>{r.clearPin}</Button>
        </div>
        <p className="learn-wrap"><mark data-color="yellow">{pinned.quote}</mark></p>
        {pinned.keywords.length > 0 && (
          <div>
            <strong>{r.tierZeroKeywords}</strong>
            <ul className="learn-list">
              {pinned.keywords.map(k => <li key={k.id}><strong>{k.term}</strong> — {k.meaning_vi}</li>)}
            </ul>
          </div>
        )}
        {pinned.savedLog ? (
          <div className="learn-feedback">
            <strong>{r.savedLogHeading}</strong>
            <p className="learn-wrap">{pinned.savedLog.answer}</p>
          </div>
        ) : (
          <p className="learn-subtle">{r.noSavedLog}</p>
        )}
        <div className="learn-actions">
          {[r.quickExplain, r.quickExample, r.quickConnect].map(promptLabel => (
            <Button
              key={promptLabel}
              type="button"
              size="sm"
              variant="outline"
              disabled={off}
              onClick={() => send(r.askPrompt(pinned.quote.slice(0, 200), promptLabel), false, true)}
            >
              {promptLabel}
            </Button>
          ))}
        </div>
      </div>
    )}

    {context.kind === "review" && <p><span className="learn-badge">{t.asking(context.number)}</span></p>}
    {historyError && <p role="status" className="learn-subtle">{t.historyError}</p>}
    <div ref={log} className="mewmew-log" role="log" aria-live="polite" aria-label={t.logLabel} tabIndex={0}>
      {ready && messages.length === 0 && <p className="learn-subtle">{t.intro}</p>}
      {messages.map((m, i) => <div key={i} className={m.role === "assistant" ? "learn-feedback" : "learn-quote"}><strong>{m.role === "user" ? t.you : t.name}</strong><p>{m.content}</p></div>)}
      {op.pending && <p className="learn-subtle">{t.thinking}</p>}
    </div>
    <Notice notice={op.notice} />
    {blocked && <p className="learn-msg" data-error="true">{blocked}</p>}
    {!pinned && <div><Button type="button" variant="outline" disabled={off} onClick={() => send(quick, false)}>{quick}</Button></div>}
    <form className="learn-form" onSubmit={e => {
      e.preventDefault()
      const clean = text.trim()
      if (!clean) return
      const prompt = pinned && !clean.includes(pinned.quote.slice(0, 24))
        ? r.askPrompt(pinned.quote.slice(0, 200), clean)
        : clean
      send(prompt, true, Boolean(pinned))
    }}>
      <label>{t.message}<textarea rows={2} required maxLength={2000} value={text} onChange={e => setText(e.target.value)} /></label>
      <div><Button type="submit" disabled={off || !text.trim()}>{op.pending ? vi.common.processing : t.send}</Button></div>
    </form>
    {context.kind === "practice" && <p className="learn-subtle">{context.mode === "reading" ? t.readsMarks : t.readsNote}</p>}
  </div>
}
