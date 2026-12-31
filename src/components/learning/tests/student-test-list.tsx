import Link from "next/link"
import { Button } from "@/components/ui/button"
import { vi } from "@/lib/i18n/vi"
import { reviewOpen, type StudentTestStatus } from "@/lib/tests/grading"
import { dateLabel } from "../common"

const t = vi.tests.student

export type TestFilter = "all" | "todo" | "done"

export const filterHref = (groupId: string, filter: TestFilter) =>
  `/student/tests?${new URLSearchParams({ group: groupId, filter }).toString()}`

const STATUS_TONE: Record<StudentTestStatus, string | undefined> = { graded: "ok", submitted: undefined, overdue: "bad", open: "warn" }

export interface TestSummary { total: number; pending: number; overdue: number; completed: number; averageGradedScore: number | null }

export function StudentTestStats({ summary, gradedCount, awaitingGradeCount }: { summary: TestSummary; gradedCount: number; awaitingGradeCount: number }) {
  return (
    <dl aria-label={t.statsLabel} className="learn-box learn-stats">
      <div><dt>{t.total}</dt><dd>{summary.total}</dd><dd className="learn-subtle">{t.publishedInClass}</dd></div>
      <div><dt>{t.todo}</dt><dd>{summary.pending}</dd>
        <dd className="learn-subtle" data-tone={summary.overdue > 0 ? "bad" : undefined}>{summary.overdue > 0 ? t.overdue(summary.overdue) : t.noOverdue}</dd></div>
      <div><dt>{t.doneGraded}</dt><dd>{summary.completed}/{summary.total}</dd>
        <dd className="learn-subtle">{awaitingGradeCount > 0 ? t.gradedAwaiting(gradedCount, awaitingGradeCount) : t.gradedOnly(gradedCount)}</dd></div>
      <div><dt>{t.average}</dt><dd>{summary.averageGradedScore === null ? "—" : `${summary.averageGradedScore}/100`}</dd>
        <dd className="learn-subtle">{gradedCount > 0 ? t.averageBasis(gradedCount) : t.noGraded}</dd></div>
    </dl>
  )
}

export function TestFilterNav({ groupId, active, summary, todoCount }: { groupId: string; active: TestFilter; summary: TestSummary; todoCount: number }) {
  const items: [TestFilter, string][] = [
    ["all", t.filterAll(summary.total)],
    ["todo", t.filterTodo(todoCount)],
    ["done", t.filterDone(summary.completed)],
  ]
  return (
    <nav aria-label={t.filterLabel} className="class-tabs">
      {items.map(([filter, label]) => (
        <Link key={filter} href={filterHref(groupId, filter)} aria-current={active === filter ? "page" : undefined}>{label}</Link>
      ))}
    </nav>
  )
}

interface CardTest { id: string; title: string; description: string; due_date: string | null; time_limit_mins: number | null }
interface CardAttempt { status: string; auto_score: number; teacher_score: number | null; submitted_at: string }

export function StudentTestCard({ test, attempt, status, leftOpen }: { test: CardTest; attempt?: CardAttempt; status: StudentTestStatus; leftOpen: boolean }) {
  const finalScore = attempt ? attempt.teacher_score ?? attempt.auto_score : null
  return (
    <section className="learn-box">
      <div className="learn-row">
        <h2>{test.title}</h2>
        <span className="learn-badge" data-tone={STATUS_TONE[status]}>{t.status[status]}</span>
      </div>
      {test.description && <p className="learn-wrap">{test.description}</p>}
      <p className="learn-subtle">
        {test.due_date ? t.due(dateLabel(test.due_date, true)) : t.noDue} ·{" "}
        {test.time_limit_mins ? t.limit(test.time_limit_mins) : t.noLimit}
      </p>
      {attempt ? (
        <div className="learn-feedback">
          <strong>{attempt.status === "graded" ? t.finalScore : t.provisional}: {finalScore}/100</strong>
          <p>
            {t.submittedAt(dateLabel(attempt.submitted_at, true))}
            {attempt.status === "submitted" && t.awaitingTeacher}
            {attempt.status === "graded" && attempt.teacher_score !== null && attempt.teacher_score !== attempt.auto_score && t.autoScore(attempt.auto_score)}
          </p>
          {status === "graded" && reviewOpen(status, test.due_date) && <Link className="learn-link" href={`/student/tests/${test.id}`}>{vi.tests.review.open}</Link>}
        </div>
      ) : (
        // M7-04: every test is taken on the exam page (sections, autosave, all question types).
        (status === "open" || leftOpen) && <div className="learn-list">{leftOpen && <p className="learn-msg">{vi.tests.taking.savedOnly}</p>}<Button asChild size="sm"><Link href={`/student/tests/${test.id}`}>{leftOpen ? vi.tests.submit : vi.tests.taking.open}</Link></Button></div>
      )}
    </section>
  )
}
