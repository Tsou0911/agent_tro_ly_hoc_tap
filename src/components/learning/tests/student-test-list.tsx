import Link from "next/link"
import { vi } from "@/lib/i18n/vi"
import { reviewOpen, type StudentTestStatus } from "@/lib/tests/grading"
import { dateLabel } from "../common"

const t = vi.tests.student

export type TestFilter = "all" | "todo" | "done"

export const filterHref = (groupId: string, filter: TestFilter) =>
  `/student/tests?${new URLSearchParams({ group: groupId, filter }).toString()}`

const STATUS_CLASS: Record<StudentTestStatus, string> = {
  graded: "learn-badge border border-emerald-200 bg-emerald-50 text-emerald-800",
  submitted: "learn-badge border border-amber-200 bg-amber-50 text-amber-900",
  overdue: "learn-badge border border-red-200 bg-red-50 text-red-800",
  open: "learn-badge border border-teal-200 bg-teal-50 text-teal-900",
}

export interface TestSummary { total: number; pending: number; overdue: number; completed: number; averageGradedScore: number | null }

export function StudentTestStats({ summary, gradedCount, awaitingGradeCount }: { summary: TestSummary; gradedCount: number; awaitingGradeCount: number }) {
  return (
    <section aria-label={t.statsLabel} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="learn-box">
        <span className="learn-subtle">{t.total}</span>
        <div className="learn-kpi"><strong>{summary.total}</strong><span>{t.unit}</span></div>
        <p className="learn-subtle">{t.publishedInClass}</p>
      </div>
      <div className="learn-box">
        <span className="learn-subtle">{t.todo}</span>
        <div className="learn-kpi"><strong>{summary.pending}</strong><span>{t.open}</span></div>
        <p className={summary.overdue > 0 ? "text-sm font-medium text-red-700" : "learn-subtle"}>
          {summary.overdue > 0 ? t.overdue(summary.overdue) : t.noOverdue}
        </p>
      </div>
      <div className="learn-box">
        <span className="learn-subtle">{t.doneGraded}</span>
        <div className="learn-kpi"><strong>{summary.completed}</strong><span>/ {summary.total}</span></div>
        <p className="learn-subtle">
          {awaitingGradeCount > 0 ? t.gradedAwaiting(gradedCount, awaitingGradeCount) : t.gradedOnly(gradedCount)}
        </p>
      </div>
      <div className="learn-box">
        <span className="learn-subtle">{t.average}</span>
        <div className="learn-kpi">
          <strong>{summary.averageGradedScore ?? "—"}</strong>
          {summary.averageGradedScore !== null && <span>/ 100</span>}
        </div>
        <p className="learn-subtle">{gradedCount > 0 ? t.averageBasis(gradedCount) : t.noGraded}</p>
      </div>
    </section>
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

export function StudentTestCard({ test, attempt, status }: { test: CardTest; attempt?: CardAttempt; status: StudentTestStatus }) {
  const finalScore = attempt ? attempt.teacher_score ?? attempt.auto_score : null
  return (
    <section className="learn-box">
      <div className="learn-row">
        <h2>{test.title}</h2>
        <span className={STATUS_CLASS[status]}>{t.status[status]}</span>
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
        status === "open" && <div><Link className="learn-link" href={`/student/tests/${test.id}`}>{vi.tests.taking.open}</Link></div>
      )}
    </section>
  )
}
