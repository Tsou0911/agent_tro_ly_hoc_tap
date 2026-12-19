"use client"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import type { TestReview } from "@/app/api/test-review/route"
import { vi } from "@/lib/i18n/vi"
import { Notice, request, useAction } from "../client"
import { Hints, Mewmew, type Hint } from "../mewmew"
import { Translatable } from "../translatable"

const t = vi.tests.review

/** gap_fill answers are stored as a JSON array, one string per blank. */
function answerText(type: string, answer: string | null) {
  if (!answer?.trim()) return t.blank
  if (type !== "gap_fill") return answer
  try {
    const blanks: unknown = JSON.parse(answer)
    return Array.isArray(blanks) ? blanks.map(b => String(b ?? "").trim() || "…").join(" / ") : answer
  } catch {
    return answer
  }
}

/** M7-08: the student's wrong questions after the test is over, explained from the class materials. */
export function MistakeReview({ attemptId, groupId, examLocked, hints }: { attemptId: string; groupId: string; examLocked: boolean; hints: Hint[] }) {
  const op = useAction()
  const [review, setReview] = useState<TestReview | null>(null)
  const [asking, setAsking] = useState<TestReview["mistakes"][number] | null>(null)
  const [lockedNow, setLockedNow] = useState(false)
  const locked = examLocked || lockedNow
  const [asked, setAsked] = useState(0)
  const topics = [...new Set(review?.mistakes.flatMap(m => (m.explanation === null ? [] : [m.topic])) ?? [])]
  const questionHints = hints.filter(h => h.question_id === asking?.question_id)
  return <section className="learn-box">
    <h2>{t.heading}</h2>
    {!review && <>
      <p className="learn-subtle">{t.intro}</p>
      <div><Button type="button" disabled={op.pending} onClick={() => void op.run(async () => {
        setReview(await request<TestReview>("test-review", { attempt_id: attemptId }))
      }, "", false)}>{op.pending ? vi.common.processing : t.button}</Button></div>
    </>}
    <Notice notice={op.notice} />
    {review && <div className="mewmew-layout"><div className="learn-list" aria-live="polite">
      {review.total_wrong === 0 ? <p>{t.noMistakes}</p> : <p>{t.count(review.total_wrong, review.mistakes.length)}</p>}
      {review.no_ai && <p className="learn-subtle" role="note">{t.noAi}</p>}
      {topics.length > 0 && <div className="learn-feedback"><h3>{t.topics}</h3><ul>{topics.map(topic => <li key={topic}>{topic}</li>)}</ul></div>}
      {review.mistakes.map(m => <article key={m.number} className="learn-item">
        <strong className="learn-wrap">{t.question(m.number)} {m.prompt}</strong>
        <p className="learn-wrap">{t.yourAnswer} {answerText(m.question_type, m.my_answer)}</p>
        {m.explanation !== null ? <Translatable className="learn-wrap" text={m.explanation} translation={m.explanation_vi} /> : !review.no_ai && <p className="learn-subtle">{t.noSource}</p>}
        {!locked && asking?.question_id === m.question_id && <Hints hints={questionHints} />}
        {!locked && <div><Button type="button" variant={asking?.question_id === m.question_id ? "default" : "outline"} aria-pressed={asking?.question_id === m.question_id} aria-label={`${vi.mewmew.askAbout}: ${t.question(m.number)}`} onClick={() => { setAsking(m); setAsked(n => n + 1) }}>{vi.mewmew.askAbout}</Button></div>}
      </article>)}
      {topics.length > 0 && <p className="learn-subtle">{t.aiNote}</p>}
    </div>
    <Mewmew asked={asked} hints={questionHints} groupId={groupId} locked={locked} onLocked={() => setLockedNow(true)} mood={{ kind: "review", total_wrong: review.total_wrong, total_graded: review.total_graded, best_streak: review.best_streak }}
      context={asking && { kind: "review", attempt_id: attemptId, question_id: asking.question_id, number: asking.number }} /></div>}
  </section>
}
