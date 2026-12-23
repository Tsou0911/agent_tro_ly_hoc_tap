"use client"
import { useCallback, useContext, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { countBlanks, isAnswered, packBlanks, unpackBlanks, type ExamQuestionView, type ExamSectionView } from "@/lib/exam/answers"
import { autoAction, clockDrift, clockJumped, clockOffset, restoreStep, secondsLeft, serverNow, syncDue, type SessionTimes, type Step } from "@/lib/exam/clock"
import { vi } from "@/lib/i18n/vi"
import { Notice, RequestError, request, useAction } from "../client"
import { SpeakingAnswer } from "./speaking-answer"
import { ExamStartedContext } from "./exam-lockdown"

const t = vi.tests
const x = vi.tests.taking
const STEP_KEY = "lingua:exam-step:"
type Exam = { session: SessionTimes & { id: string; server_now: string }; sections: ExamSectionView[]; questions: ExamQuestionView[] }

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
  const [step, setStep] = useState<Step>({ index: 0, startedAt: 0, deadline: null, seenAt: 0 })
  const [now, setNow] = useState(0)
  const [saveNote, setSaveNote] = useState("")
  const [confirmBlank, setConfirmBlank] = useState(false)
  const [closed, setClosed] = useState("")
  const sessionId = useRef("")
  const offset = useRef(0)
  const stepNow = useRef(step)
  const drift = useRef(0)
  const needSync = useRef(false)
  const syncing = useRef(false)
  const lastSync = useRef(-Infinity)
  const lastSubmit = useRef(-Infinity)
  const latest = useRef<Record<string, string>>({})
  const dirty = useRef(false)
  const saving = useRef(false)
  const finished = useRef(false)
  const advancedFrom = useRef(-1)

  const running = exam !== null && !closed

  const keepStep = useCallback((next: Step) => {
    stepNow.current = next
    try { sessionStorage.setItem(STEP_KEY + sessionId.current, JSON.stringify(next)) } catch { /* Storage is optional. */ }
  }, [])

  // Reads the session's times again. Never touches the answers: what the student typed here is newer than the server's draft.
  const resync = useCallback(async () => {
    needSync.current = false
    syncing.current = true
    lastSync.current = performance.now()
    try {
      const { session } = await request<Exam>("exam", { test_id: testId })
      if (finished.current) return
      offset.current = Math.max(offset.current, clockOffset(session.server_now))
      const next = restoreStep(stepNow.current, Infinity, session, serverNow(offset.current))
      keepStep(next)
      setStep(next)
      setExam(e => e && { ...e, session })
    } catch (err) {
      if (finished.current) return
      const code = err instanceof RequestError ? err.code : undefined
      if (code === "EXAM_EXPIRED" && stepNow.current.deadline) {
        offset.current = Math.max(offset.current, clockOffset(stepNow.current.deadline))
      } else if (code === "EXAM_CLOSED") {
        finished.current = true
        setClosed((err as RequestError).message)
        router.refresh()
      } else needSync.current = true // Offline or rate limited: the tick tries again after RETRY_MS.
    } finally {
      syncing.current = false
      setNow(serverNow(offset.current))
    }
  }, [keepStep, router, testId])

  useEffect(() => {
    if (!running) return
    drift.current = clockDrift()
    const tick = () => {
      const before = drift.current
      drift.current = clockDrift()
      if (clockJumped(before, drift.current)) needSync.current = true
      const time = serverNow(offset.current)
      if (!needSync.current && !syncing.current && !finished.current) keepStep({ ...stepNow.current, seenAt: time })
      setNow(time)
      if (syncDue({
        needed: needSync.current, running: syncing.current, finished: finished.current, sinceSyncMs: performance.now() - lastSync.current,
      })) void resync()
    }
    const back = () => { needSync.current = true; tick() }
    const shown = () => { if (!document.hidden) back() }
    const timer = setInterval(tick, 1000)
    document.addEventListener("visibilitychange", shown)
    window.addEventListener("pageshow", back)
    window.addEventListener("online", back)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", shown)
      window.removeEventListener("pageshow", back)
      window.removeEventListener("online", back)
    }
  }, [running, keepStep, resync])

  const save = useCallback(async () => {
    if (!sessionId.current || !dirty.current || saving.current || finished.current) return
    saving.current = true
    dirty.current = false
    setSaveNote(x.saving)
    try {
      const result = await request<{ saved_at: string }>("exam", { session_id: sessionId.current, answers: latest.current }, "PUT")
      // performance.now() can pause while the computer sleeps: a save only ever moves the clock forward.
      offset.current = Math.max(offset.current, clockOffset(result.saved_at))
      setSaveNote(x.savedAt(new Date(result.saved_at).toLocaleTimeString("vi-VN")))
    } catch (err) {
      dirty.current = true
      // A save racing the submit is refused once the session closes; the submit carries the answers.
      if (!finished.current) {
        setSaveNote(err instanceof RequestError ? err.message : x.saveFailed)
        if (err instanceof RequestError) needSync.current = true // Refused: the session may be over.
      }
    } finally {
      saving.current = false
    }
  }, [])
  useEffect(() => { if (!running) return; const timer = setInterval(() => void save(), 10_000); return () => clearInterval(timer) }, [running, save])

  function change(id: string, value: string) {
    latest.current = { ...latest.current, [id]: value }
    dirty.current = true
    setAnswers(latest.current)
    setConfirmBlank(false)
  }
  function goTo(next: Step) {
    keepStep(next)
    setStep(next)
    setConfirmBlank(false)
  }
  function nextSection() {
    const time = serverNow(offset.current)
    void save()
    goTo({ ...stepNow.current, index: step.index + 1, startedAt: time, seenAt: time })
  }
  function submit() {
    void op.run(async () => {
      finished.current = true
      lastSubmit.current = performance.now()
      try {
        await request("tests", { test_id: testId, answers: latest.current }, "PUT")
      } catch (err) {
        finished.current = false
        needSync.current = true // Submitted already, locked or just offline? The sync tells, then the page retries.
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

  // Deadline or last section over → submit, again after RETRY_MS if it failed (late, the server keeps only autosaved answers);
  // an earlier section over → move on once.
  useEffect(() => {
    if (!exam || finished.current) return
    const action = autoAction({
      expired, sectionOver: sectionLeft === 0, last, pending: op.pending,
      syncPending: needSync.current || syncing.current, sinceSubmitMs: performance.now() - lastSubmit.current,
    })
    if (action === "submit") submit()
    else if (action === "advance" && advancedFrom.current !== step.index) {
      advancedFrom.current = step.index
      nextSection()
    }
  })

  if (closed) return <p className="learn-msg" data-error="true" role="alert">{closed}</p>
  if (!exam || !section) {
    return <div className="learn-list"><div><Button type="button" disabled={op.pending} onClick={() => void op.run(async () => {
      const result = await request<Exam & { answers: Record<string, string> }>("exam", { test_id: testId })
      sessionId.current = result.session.id
      offset.current = clockOffset(result.session.server_now)
      latest.current = result.answers ?? {}
      setAnswers(latest.current)
      let saved: unknown = null
      try { saved = JSON.parse(sessionStorage.getItem(STEP_KEY + result.session.id) ?? "null") } catch { /* Start from the first section. */ }
      const time = serverNow(offset.current)
      goTo(restoreStep(saved, result.sections.length, result.session, time))
      setNow(time)
      setExam({ session: result.session, sections: result.sections, questions: result.questions })
      lockdown?.(result.session)
    }, "", false)}>{op.pending ? t.opening : x.start}</Button></div><Notice notice={op.notice} /></div>
  }

  const types = { ...t.types, ...t.examTypes } // In render: a copy made at module load would keep the first language.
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
        <span className="learn-badge">{types[q.question_type]}</span>
        <span className="learn-subtle">{isAnswered(q.question_type, answers[q.id]) ? t.answered : t.unanswered}</span>
      </div>
      <p className="learn-wrap">{q.prompt}</p>
      <Answer q={q} sessionId={exam.session.id} value={answers[q.id]} onChange={v => change(q.id, v)} />
    </fieldset>)}
    {!last && <div className="learn-actions">
      <p className="learn-subtle">{x.noGoingBack}</p>
      <Button type="button" variant="outline" disabled={op.pending || expired} onClick={nextSection}>{x.next}</Button>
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
