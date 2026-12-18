"use client"
import { useCallback, useContext, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { countBlanks, isAnswered, packBlanks, unpackBlanks, type ExamQuestionView, type ExamSectionView } from "@/lib/exam/answers"
import { vi } from "@/lib/i18n/vi"
import { Notice, RequestError, request, useAction } from "../client"
import { SpeakingAnswer } from "./speaking-answer"
import { ExamStartedContext } from "./exam-lockdown"

const t = vi.tests
const x = vi.tests.taking
const TYPES = { ...t.types, ...t.examTypes }
const STEP_KEY = "lingua:exam-step:"
type Exam = { session: { id: string; deadline: string | null }; sections: ExamSectionView[]; questions: ExamQuestionView[] }
type Step = { index: number; startedAt: number }
const secondsLeft = (endMs: number, now: number) => Math.max(0, Math.ceil((endMs - now) / 1000))

function Answer({ q, sessionId, value, onChange }: { q: ExamQuestionView; sessionId: string; value: string | undefined; onChange: (v: string) => void }) {
  if (q.options.length > 0 && (q.question_type === "mcq" || q.question_type === "reading" || q.question_type === "listening")) {
    return <>{q.options.map(opt => <label className="learn-choice" key={opt}><input type="radio" name={q.id} value={opt} checked={value === opt} onChange={() => onChange(opt)} /> {opt}</label>)}</>
  }
  if (q.question_type === "gap_fill") {
    const blanks = unpackBlanks(value, countBlanks(q.prompt))
    return <>{blanks.map((blank, i) => <label key={i}>{x.blank(i + 1)}<input value={blank} maxLength={500} onChange={e => onChange(packBlanks(blanks.map((old, j) => (j === i ? e.target.value : old))))} /></label>)}</>
  }
  if (q.question_type === "speaking") return <SpeakingAnswer sessionId={sessionId} questionId={q.id} value={value} onChange={onChange} />
  if (q.question_type === "essay") {
    return <label>{t.answer}<textarea value={value ?? ""} onChange={e => onChange(e.target.value)} maxLength={10000} rows={6} /></label>
  }
  return <label>{t.answer}<input value={value ?? ""} onChange={e => onChange(e.target.value)} maxLength={2000} /></label>
}

/**
 * One section at a time, forward only. The whole-exam deadline is enforced by the server (save_exam_answers, submit_test).
 * shortcut: per-section time limits are client-only (kept in sessionStorage), a student can outlast them by clearing storage;
 * add a server section_started_at when lockdown exams need it (M8).
 */
export function ExamAttempt({ testId }: { testId: string }) {
  const router = useRouter()
  const op = useAction()
  const lockdown = useContext(ExamStartedContext) // M8-02: set only for proctored exams
  const [exam, setExam] = useState<Exam | null>(null)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [step, setStep] = useState<Step>({ index: 0, startedAt: 0 })
  const [now, setNow] = useState(0)
  const [saveNote, setSaveNote] = useState("")
  const [confirmBlank, setConfirmBlank] = useState(false)
  const sessionId = useRef("")
  const latest = useRef<Record<string, string>>({})
  const dirty = useRef(false)
  const saving = useRef(false)
  const finished = useRef(false)
  const autoSubmitted = useRef(false)
  const advancedFrom = useRef(-1)

  useEffect(() => { setNow(Date.now()); const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer) }, [])

  const save = useCallback(async () => {
    if (!sessionId.current || !dirty.current || saving.current || finished.current) return
    saving.current = true
    dirty.current = false
    setSaveNote(x.saving)
    try {
      const result = await request<{ saved_at: string }>("exam", { session_id: sessionId.current, answers: latest.current }, "PUT")
      setSaveNote(x.savedAt(new Date(result.saved_at).toLocaleTimeString("vi-VN")))
    } catch (err) {
      dirty.current = true
      // A save racing the submit is refused once the session closes; the submit carries the answers.
      if (!finished.current) setSaveNote(err instanceof RequestError ? err.message : x.saveFailed)
    } finally {
      saving.current = false
    }
  }, [])
  useEffect(() => { if (!exam) return; const timer = setInterval(() => void save(), 10_000); return () => clearInterval(timer) }, [exam, save])

  function change(id: string, value: string) {
    latest.current = { ...latest.current, [id]: value }
    dirty.current = true
    setAnswers(latest.current)
    setConfirmBlank(false)
  }
  function goTo(next: Step) {
    setStep(next)
    setConfirmBlank(false)
    try { sessionStorage.setItem(STEP_KEY + sessionId.current, JSON.stringify(next)) } catch { /* Storage is optional. */ }
  }
  function submit() {
    void op.run(async () => {
      finished.current = true
      try {
        await request("tests", { test_id: testId, answers: latest.current }, "PUT")
      } catch (err) {
        finished.current = false
        throw err
      }
      try { sessionStorage.removeItem(STEP_KEY + sessionId.current) } catch { /* Nothing to clean. */ }
      router.refresh()
    }, t.submittedNotice, false)
  }

  const section = exam?.sections[step.index]
  const last = exam ? step.index === exam.sections.length - 1 : false
  const deadlineMs = exam?.session.deadline ? Date.parse(exam.session.deadline) : Number.NaN
  const remaining = Number.isFinite(deadlineMs) && now ? secondsLeft(deadlineMs, now) : null
  const sectionLeft = section?.time_limit_mins && now ? secondsLeft(step.startedAt + section.time_limit_mins * 60_000, now) : null
  const expired = remaining === 0

  // Deadline or last section over → submit once (late, the server keeps only autosaved answers); an earlier section over → move on once.
  useEffect(() => {
    if (!exam || finished.current) return
    if (expired || (sectionLeft === 0 && last)) {
      if (!autoSubmitted.current) { autoSubmitted.current = true; submit() }
    }
    else if (sectionLeft === 0 && advancedFrom.current !== step.index) {
      advancedFrom.current = step.index
      void save()
      goTo({ index: step.index + 1, startedAt: Date.now() })
    }
  })

  if (!exam || !section) {
    return <div className="learn-list"><div><Button type="button" disabled={op.pending} onClick={() => void op.run(async () => {
      const result = await request<Exam & { answers: Record<string, string> }>("exam", { test_id: testId })
      sessionId.current = result.session.id
      latest.current = result.answers ?? {}
      setAnswers(latest.current)
      let saved: Step = { index: 0, startedAt: Date.now() }
      try {
        const raw = JSON.parse(sessionStorage.getItem(STEP_KEY + result.session.id) ?? "null")
        if (Number.isInteger(raw?.index) && raw.index >= 0 && raw.index < result.sections.length && Number.isFinite(raw?.startedAt)) saved = raw
      } catch { /* Start from the first section. */ }
      goTo(saved)
      setExam({ session: result.session, sections: result.sections, questions: result.questions })
      lockdown?.(result.session)
    }, "", false)}>{op.pending ? t.opening : x.start}</Button></div><Notice notice={op.notice} /></div>
  }

  const shown = exam.questions.filter(q => q.section_id === section.id)
  const answeredCount = exam.questions.filter(q => isAnswered(q.question_type, answers[q.id])).length
  const blankCount = exam.questions.length - answeredCount
  const playsLeft = Math.max(0, (section.max_plays ?? 0) - section.plays_used)
  const setPlays = (id: string, used: number) =>
    setExam(e => e && { ...e, sections: e.sections.map(s => (s.id === id ? { ...s, plays_used: used } : s)) })
  const listen = (id: string) => op.run(async () => {
    try {
      const result = await request<{ url: string; plays_used: number }>("exam/audio", { session_id: exam.session.id, section_id: id })
      setPlays(id, result.plays_used)
      await new Audio(result.url).play().catch(() => { throw new Error(x.audioFailed) })
    } catch (err) {
      if (err instanceof RequestError && err.code === "NO_PLAYS_LEFT") setPlays(id, section.max_plays ?? 0)
      throw err
    }
  }, "", false)

  return <form className="learn-form learn-exam" onBlur={() => void save()} onSubmit={e => {
    e.preventDefault()
    if (blankCount > 0 && !confirmBlank && !expired) { setConfirmBlank(true); return }
    submit()
  }}>
    <div className="learn-row learn-exam-bar">
      <span className="learn-badge" role="status">{t.answeredCount(answeredCount, exam.questions.length)}</span>
      {remaining !== null && !expired && <strong>{t.timeLeft(Math.floor(remaining / 60), remaining % 60)}</strong>}
      {saveNote && <span className="learn-subtle" aria-live="polite">{saveNote}</span>}
    </div>
    {expired && <p className="learn-msg" data-error="true" role="alert">{x.timeUp}</p>}
    {(exam.sections.length > 1 || section.title) && <section className="learn-box">
      <h2>{x.section(step.index + 1, exam.sections.length, section.title ?? x.general)}</h2>
      {sectionLeft !== null && <p className="learn-subtle" role="timer">{x.sectionTimeLeft(Math.floor(sectionLeft / 60), sectionLeft % 60)}</p>}
      {section.passage && <p className="learn-wrap">{section.passage}</p>}
      {section.has_audio && section.id && <div><Button type="button" variant="outline" disabled={op.pending || expired || playsLeft === 0} onClick={() => void listen(section.id as string)}>{playsLeft > 0 ? x.listen(playsLeft) : x.noPlaysLeft}</Button></div>}
    </section>}
    {shown.map(q => <fieldset disabled={op.pending || expired} className="learn-question" key={q.id}>
      <legend className="font-semibold px-1">{t.questionHeader(exam.questions.indexOf(q) + 1, q.points)}</legend>
      <div className="learn-row">
        <span className="learn-badge">{TYPES[q.question_type]}</span>
        <span className="learn-subtle">{isAnswered(q.question_type, answers[q.id]) ? t.answered : t.unanswered}</span>
      </div>
      <p className="learn-wrap">{q.prompt}</p>
      <Answer q={q} sessionId={exam.session.id} value={answers[q.id]} onChange={v => change(q.id, v)} />
    </fieldset>)}
    {!last && <div className="learn-actions">
      <p className="learn-subtle">{x.noGoingBack}</p>
      <Button type="button" variant="outline" disabled={op.pending || expired} onClick={() => { void save(); goTo({ index: step.index + 1, startedAt: Date.now() }) }}>{x.next}</Button>
    </div>}
    {confirmBlank && blankCount > 0 ? (
      <div className="learn-msg" data-error="true" role="alert">
        <p>{t.blankWarning(blankCount)}</p>
        <div className="learn-actions mt-2">
          <Button type="submit" disabled={op.pending}>{op.pending ? t.submitting : t.confirmSubmit}</Button>
          <Button type="button" variant="outline" disabled={op.pending} onClick={() => setConfirmBlank(false)}>{t.keepWorking}</Button>
        </div>
      </div>
    ) : (
      <div><Button type="submit" disabled={op.pending}>{op.pending ? t.submitting : t.submit}</Button></div>
    )}
    <Notice notice={op.notice} />
  </form>
}
