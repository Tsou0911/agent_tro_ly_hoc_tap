"use client"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import type { EvaluationSuggestion } from "@/lib/ai/evaluator"
import { vi } from "@/lib/i18n/vi"
import { Notice, Submit, request, useAction, val } from "../client"

const t = vi.tests

export function Publish({ id }: { id: string }) {
  const op = useAction()
  return <div className="learn-list"><div><Button type="button" variant="outline" disabled={op.pending} onClick={() => void op.run(async () => { await request("tests", { test_id: id, is_published: true }, "PATCH") }, t.published)}>{t.publish}</Button></div><Notice notice={op.notice} /></div>
}

export function Grade({ id, score }: { id: string; score: number | null }) {
  const op = useAction()
  return <form className="learn-form" onSubmit={e => {
    e.preventDefault(); const data = new FormData(e.currentTarget)
    void op.run(async () => { await request("tests", { id, teacher_score: Number(val(data, "score")) }, "PATCH") }, t.scoreSaved)
  }}><label>{t.wholeScore}<input type="number" name="score" min={0} max={100} step=".01" required defaultValue={score ?? ""} /></label>
    <Submit pending={op.pending}>{t.saveScore}</Submit><Notice notice={op.notice} /></form>
}

/** M7-06: AI score suggestion for one essay/speaking answer. Shown only; the teacher types the final score in Grade. */
export function EvaluateAnswer({ attemptId, questionId }: { attemptId: string; questionId: string }) {
  const op = useAction()
  const [result, setResult] = useState<EvaluationSuggestion | null>(null)
  const e = t.evaluate
  return <div className="learn-list">
    <div><Button type="button" variant="outline" disabled={op.pending} onClick={() => void op.run(async () => {
      setResult(await request<EvaluationSuggestion>("tests/evaluate", { attempt_id: attemptId, question_id: questionId }))
    }, "", false)}>{op.pending ? vi.common.processing : e.button}</Button></div>
    <Notice notice={op.notice} />
    {result && <div className="learn-quote" aria-live="polite">
      <p className="learn-subtle">{e.teacherDecides}</p>
      <strong>{e.score(result.score, result.max_points)}</strong>
      <p>{e.criteria}</p>
      <ul>{result.criteria.map((c, i) => <li key={i}><strong>{c.name}</strong>: {c.comment}</li>)}</ul>
      <p>{e.feedback}</p>
      <p className="learn-wrap">{result.feedback}</p>
    </div>}
  </div>
}
