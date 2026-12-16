"use client"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { Notice, request, useAction } from "../client"
import type { StudentQuestion } from "./types"

const t = vi.tests
const isAnswered = (value: string | undefined) => typeof value === "string" && value.trim().length > 0

export function TestAttempt({ id, userId, due }: { id: string; userId: string; due: string | null }) {
  const router = useRouter()
  const op = useAction()
  const [questions, setQuestions] = useState<StudentQuestion[] | null>(null)
  const [deadline, setDeadline] = useState<string | null>(due)
  const [now, setNow] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [confirmBlankSubmit, setConfirmBlankSubmit] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const draftKey = "lingua:exam:" + userId + ":" + id
  useEffect(() => { setNow(Date.now()); const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer) }, [])
  const deadlineMs = deadline ? Date.parse(deadline) : Number.NaN
  const remaining = Number.isFinite(deadlineMs) ? Math.max(0, Math.ceil((deadlineMs - now) / 1000)) : null
  const expired = remaining === 0
  function change(qid: string, value: string) {
    const next = { ...answers, [qid]: value }; setAnswers(next)
    setConfirmBlankSubmit(false)
    try { sessionStorage.setItem(draftKey, JSON.stringify(next)) } catch { /* Browser storage is optional. */ }
  }
  if (submitted) return <p role="status" className="learn-feedback">{t.submittedRefreshing}</p>
  if (!questions) return <div className="learn-list"><div><Button type="button" disabled={op.pending || expired} onClick={() => void op.run(async () => {
    const result = await request<{ questions: StudentQuestion[]; deadline: string | null }>("tests", { action: "begin", test_id: id })
    setDeadline(result.deadline ?? due)
    let draft: Record<string, string> = {}
    try { const raw = JSON.parse(sessionStorage.getItem(draftKey) ?? "{}"); draft = Object.fromEntries(result.questions.filter(q => typeof raw?.[q.id] === "string").map(q => [q.id, raw[q.id]])) } catch { /* Start with an empty answer sheet. */ }
    setAnswers(draft); setConfirmBlankSubmit(false); setQuestions(result.questions)
  }, "", false)}>{expired ? t.expired : op.pending ? t.opening : t.startOrContinue}</Button></div><Notice notice={op.notice} /></div>

  const totalCount = questions.length
  const answeredCount = questions.filter(q => isAnswered(answers[q.id])).length
  const blankCount = totalCount - answeredCount

  return <form className="learn-form" onSubmit={e => {
    e.preventDefault()
    if (blankCount > 0 && !confirmBlankSubmit) {
      setConfirmBlankSubmit(true)
      return
    }
    void op.run(async () => {
      await request("tests", { test_id: id, answers }, "PUT")
      setSubmitted(true)
      setConfirmBlankSubmit(false)
      try { sessionStorage.removeItem(draftKey) } catch { /* Draft has no effect after submission. */ }
      router.refresh()
    }, t.submittedNotice, false)
  }}>
    <div className="learn-row">
      <span className="learn-badge" role="status">{t.answeredCount(answeredCount, totalCount)}</span>
      {remaining !== null && !expired && <span className="learn-subtle">{t.timeLeft(Math.floor(remaining / 60), remaining % 60)}</span>}
    </div>
    {expired && <p className="learn-msg" data-error="true" role="alert">{t.timeUp}</p>}
    {questions.map((q, i) => <fieldset disabled={op.pending || expired} className="learn-question" key={q.id}>
      <legend className="font-semibold px-1">{t.questionHeader(i + 1, q.points)}</legend>
      <div className="learn-row">
        <span className="learn-badge">{t.types[q.question_type]}</span>
        <span className="learn-subtle">{isAnswered(answers[q.id]) ? t.answered : t.unanswered}</span>
      </div>
      <p className="learn-wrap">{q.prompt}</p>
      {q.question_type === "mcq" && Array.isArray(q.options) ? q.options.filter((v): v is string => typeof v === "string").map(opt => <label className="learn-choice" key={opt}><input type="radio" name={q.id} value={opt} checked={answers[q.id] === opt} onChange={() => change(q.id, opt)} /> {opt}</label>) :
        <label>{t.answer}<textarea value={answers[q.id] ?? ""} onChange={e => change(q.id, e.target.value)} maxLength={5000} rows={q.question_type === "essay" ? 5 : 2} /></label>}
    </fieldset>)}
    {confirmBlankSubmit && blankCount > 0 ? (
      <div className="learn-msg" data-error="true" role="alert">
        <p>{t.blankWarning(blankCount)}</p>
        <div className="learn-actions mt-2">
          <Button type="submit" disabled={op.pending || expired}>{op.pending ? t.submitting : t.confirmSubmit}</Button>
          <Button type="button" variant="outline" disabled={op.pending} onClick={() => setConfirmBlankSubmit(false)}>{t.keepWorking}</Button>
        </div>
      </div>
    ) : (
      <div><Button type="submit" disabled={op.pending || expired}>{op.pending ? t.submitting : t.submit}</Button></div>
    )}
    <Notice notice={op.notice} />
  </form>
}
