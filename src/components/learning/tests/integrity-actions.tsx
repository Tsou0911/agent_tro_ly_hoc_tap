"use client"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import type { IntegrityDecision } from "@/types/database"
import { Notice, Submit, request, useAction, val } from "../client"

const t = vi.integrity

/** M8-10: reopens an exam the violation policy locked. */
export function Resume({ sessionId }: { sessionId: string }) {
  const op = useAction()
  const [status, setStatus] = useState("")
  // No page refresh: it would remove this box and, with it, what the teacher must tell the student.
  if (status) return <p className="learn-feedback" role="status">{status === "active" ? t.resumed : t.resumeGraded}</p>
  return <div className="learn-list">
    <p className="learn-subtle">{t.resumeHint}</p>
    <div><Button type="button" disabled={op.pending} onClick={() => void op.run(async () => {
      setStatus((await request<{ status: string }>("integrity", { session_id: sessionId, resume: true }, "PATCH")).status)
    }, "", false)}>{op.pending ? vi.common.processing : t.resume}</Button></div>
    <Notice notice={op.notice} />
  </div>
}

/** M8-05: the LLM's wording of the computed signals, written on demand and kept in the report. */
export function Explain({ sessionId, initial }: { sessionId: string; initial: string | null }) {
  const op = useAction()
  const [text, setText] = useState(initial)
  if (text) return <div className="learn-quote" aria-live="polite">
    <p className="learn-subtle">{t.explainNote}</p>
    <p className="learn-wrap">{text}</p>
  </div>
  return <div className="learn-list">
    <div><Button type="button" variant="outline" disabled={op.pending} onClick={() => void op.run(async () => {
      setText((await request<{ explanation: string }>("integrity", { session_id: sessionId })).explanation)
    }, "", false)}>{op.pending ? vi.common.processing : t.explain}</Button></div>
    <Notice notice={op.notice} />
  </div>
}

/** M8-10: the teacher's decision on one session (rule 13: only the teacher decides; no score changes). */
export function Decide({ sessionId, decision, note }: { sessionId: string; decision: IntegrityDecision | null; note: string | null }) {
  const op = useAction()
  return <form className="learn-form" onSubmit={e => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    void op.run(async () => {
      await request("integrity", { session_id: sessionId, decision: val(data, "decision"), note: val(data, "note") }, "PATCH")
    }, t.saved)
  }}>
    <fieldset className="learn-list">
      <legend className="learn-label">{t.decision}</legend>
      {(Object.keys(t.decisions) as IntegrityDecision[]).map(key => <label key={key} className="learn-choice">
        <input type="radio" name="decision" value={key} required defaultChecked={decision === key} />{t.decisions[key]}
      </label>)}
    </fieldset>
    <label>{t.note}<textarea name="note" maxLength={2000} rows={2} defaultValue={note ?? ""} /></label>
    <Submit pending={op.pending}>{t.save}</Submit>
    <Notice notice={op.notice} />
  </form>
}
