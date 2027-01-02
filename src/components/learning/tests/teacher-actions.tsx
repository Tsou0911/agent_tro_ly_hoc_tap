"use client"
import { Button } from "@/components/ui/button"
import { countBlanks, formatGapKey, parseGapKey } from "@/lib/exam/answers"
import { vi } from "@/lib/i18n/vi"
import type { Question } from "@/types/database"
import { Notice, Submit, request, useAction, val } from "../client"

const t = vi.tests

export function Publish({ id }: { id: string }) {
  const op = useAction()
  return <form className="learn-form" onSubmit={e => {
    e.preventDefault(); const due = val(new FormData(e.currentTarget), "due_date")
    void op.run(async () => { await request("tests", { test_id: id, is_published: true, ...(due && { due_date: new Date(due).toISOString() }) }, "PATCH") }, t.published)
  }}><label>{t.newDue}<input name="due_date" type="datetime-local" max="9999-12-31T23:59" /></label>
    <div><Button type="submit" variant="outline" disabled={op.pending}>{t.publish}</Button></div><Notice notice={op.notice} /></form>
}

export function Grade({ id, score }: { id: string; score: number | null }) {
  const op = useAction()
  return <form className="learn-form" onSubmit={e => {
    e.preventDefault(); const data = new FormData(e.currentTarget)
    void op.run(async () => { await request("tests", { id, teacher_score: Number(val(data, "score")) }, "PATCH") }, t.scoreSaved)
  }}><label>{t.wholeScore}<input type="number" name="score" min={0} max={100} step=".01" required defaultValue={score ?? ""} /></label>
    <Submit pending={op.pending}>{t.saveScore}</Submit><Notice notice={op.notice} /></form>
}

/** Only for a test without submissions; the server also refuses one that a student has started. */
export function DeleteTest({ id, title }: { id: string; title: string }) {
  const op = useAction()
  return <div><Button type="button" variant="outline" disabled={op.pending} onClick={() => {
    if (window.confirm(t.deleteConfirm(title))) void op.run(async () => { await request("tests", { test_id: id }, "DELETE") }, t.deleted)
  }}>{t.deleteTest}</Button><Notice notice={op.notice} /></div>
}

export function FixKey({ question: q }: { question: Pick<Question, "id" | "question_type" | "prompt" | "options" | "correct_answer"> }) {
  const op = useAction()
  const gaps = q.question_type === "gap_fill"
  const options = q.question_type !== "short_answer" && !gaps && Array.isArray(q.options) ? q.options.map(String) : []
  return <details className="learn-details"><summary>{t.fixKey}</summary><form className="learn-form" onSubmit={e => {
    e.preventDefault(); const typed = val(new FormData(e.currentTarget), "key")
    let rescored = 0
    void op.run(async () => {
      const correct_answer = gaps ? parseGapKey(typed, countBlanks(q.prompt)) : typed
      if (!correct_answer) throw new Error(t.exam.blanksInvalid)
      rescored = (await request<{ rescored: number }>("tests", { question_id: q.id, correct_answer }, "PATCH")).rescored
    }, () => t.keyFixed(rescored))
  }}><label>{gaps ? t.exam.blanksKey : t.correctAnswer}{options.length
      ? <select name="key" defaultValue={q.correct_answer ?? ""}>{options.map(o => <option key={o} value={o}>{o}</option>)}</select>
      : <input name="key" required maxLength={2000} defaultValue={gaps ? formatGapKey(q.correct_answer ?? "") : q.correct_answer ?? ""} />}</label>
    <p className="learn-subtle">{t.fixKeyHint}</p>
    <Submit pending={op.pending}>{t.fixKeySave}</Submit><Notice notice={op.notice} /></form></details>
}
