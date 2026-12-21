"use client"
import { useEffect, useRef, useState } from "react"
import { Cat } from "lucide-react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { moodLines, type Mood } from "@/lib/progress/mood"
import type { WeakPoint } from "@/lib/progress/weak-points"
import { Notice, RequestError, request, Submit, useAction } from "./client"

const t = vi.mewmew

export type MewmewContext =
  | { kind: "review"; attempt_id: string; question_id: string; number: number }
  | { kind: "practice"; session_id: string; mode: "listening" | "speaking" | "writing" | "reading"; topic: string; work: string; pasted?: string; material_id?: string; chunk_index?: number; keywords?: string[]; note?: string }
type Message = { role: "user" | "assistant"; content: string }
export type Hint = { id: string; body: string; material_id: string | null; question_id: string | null }
export type MewmewMemory = { explain_style: keyof typeof t.memory.styles; use_weak_points: boolean; weak_points: WeakPoint[] }
type Reply = { answer: string; question: string }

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
 * M9-02a: the study companion next to an exercise. Praise and comfort (`mood`) come from the result already on the page,
 * without a request. Rule 12: `locked` comes from the server, and a 423 closes the panel at once.
 */
export function Mewmew({ groupId, context, mood, locked, blocked, hints = [], memory, onLocked, asked = 0 }: {
  groupId: string; context: MewmewContext | null; mood: Mood | null; locked: boolean; blocked?: string
  hints?: Hint[]
  memory?: MewmewMemory
  onLocked?: () => void
  /** Goes up on each "ask Mewmew" click: opens the panel and moves the student to it. */
  asked?: number
}) {
  const [open, setOpen] = useState(false)
  const [opened, setOpened] = useState(false) // once opened the chat stays mounted, so closing the panel loses nothing
  const panel = useRef<HTMLElement>(null)
  const [lockedNow, setLockedNow] = useState(false)
  useEffect(() => { if (window.matchMedia("(min-width:1024px)").matches) setOpen(true) }, [])
  useEffect(() => { if (open) setOpened(true) }, [open])
  useEffect(() => {
    if (!asked) return
    setOpen(true)
    panel.current?.focus({ preventScroll: true })
    panel.current?.scrollIntoView({ block: window.matchMedia("(min-width:1024px)").matches ? "nearest" : "start" })
  }, [asked, opened]) // opened: the first click mounts the chat, so there is room to scroll only after it
  const closed = locked || lockedNow
  const lock = () => { setLockedNow(true); onLocked?.() }
  const key = context && new URLSearchParams({ group_id: groupId, ...conversation(context) }).toString()
  return <aside ref={panel} tabIndex={-1} className="mewmew" aria-label={t.panel}>
    {closed ? <p className="learn-subtle" role="status">{t.locked}</p> : <>
      {mood && moodLines(mood).length > 0 && <div className="learn-feedback" role="status">{moodLines(mood).map(line => <p key={line}>{line}</p>)}</div>}
      {/* In the review the hint also sits under its question; below 1024px that scrolls away, so it is repeated here. */}
      <div className={context?.kind === "review" ? "contents lg:hidden" : "contents"}><Hints hints={hints} /></div>
      <details className="learn-details" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
        <summary><Cat size={18} aria-hidden="true" className="mr-1 inline" />{t.name}</summary>
        {opened && (context && key ? <Chat key={key} query={key} groupId={groupId} context={context} blocked={blocked} onLocked={lock} />
          : <p className="learn-subtle">{t.pickQuestion}</p>)}
      </details>
      {memory && <MemorySettings groupId={groupId} memory={memory} onLocked={lock} />}
      {context?.kind === "review" && <p className="learn-subtle">{t.memory.reviewNote}</p>}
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

function Chat({ query, groupId, context, blocked, onLocked }: { query: string; groupId: string; context: MewmewContext; blocked?: string; onLocked: () => void }) {
  const op = useAction()
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState("")
  const [ready, setReady] = useState(false) // history first: a reply sent before it arrives would show twice
  const [historyError, setHistoryError] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  const lock = useRef(onLocked)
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

  function send(message: string, typed: boolean) {
    void op.run(async () => {
      try {
        const body = context.kind === "review" ? conversation(context) : context
        const reply = await request<Reply>("mewmew", { group_id: groupId, message, context: body })
        setMessages(list => [...list, { role: "user", content: message }, { role: "assistant", content: [reply.answer, reply.question].filter(Boolean).join("\n\n") }])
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
    {context.kind === "review" && <p><span className="learn-badge">{t.asking(context.number)}</span></p>}
    {historyError && <p role="status" className="learn-subtle">{t.historyError}</p>}
    <div ref={log} className="mewmew-log" role="log" aria-live="polite" aria-label={t.logLabel} tabIndex={0}>
      {ready && messages.length === 0 && <p className="learn-subtle">{t.intro}</p>}
      {messages.map((m, i) => <div key={i} className={m.role === "assistant" ? "learn-feedback" : "learn-quote"}><strong>{m.role === "user" ? t.you : t.name}</strong><p>{m.content}</p></div>)}
      {op.pending && <p className="learn-subtle">{t.thinking}</p>}
    </div>
    <Notice notice={op.notice} />
    {blocked && <p className="learn-msg" data-error="true">{blocked}</p>}
    <div><Button type="button" variant="outline" disabled={off} onClick={() => send(quick, false)}>{quick}</Button></div>
    <form className="learn-form" onSubmit={e => { e.preventDefault(); if (text.trim()) send(text.trim(), true) }}>
      <label>{t.message}<textarea rows={2} required maxLength={2000} value={text} onChange={e => setText(e.target.value)} /></label>
      <div><Button type="submit" disabled={off || !text.trim()}>{op.pending ? vi.common.processing : t.send}</Button></div>
    </form>
    {context.kind === "practice" && <p className="learn-subtle">{context.mode === "reading" ? t.readsMarks : t.readsNote}</p>}
  </div>
}
