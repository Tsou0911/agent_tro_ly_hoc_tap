import Link from "next/link"
import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { PageIntro, dateLabel } from "@/components/learning/common"
import { ExamAttempt, SubmitSaved } from "@/components/learning/tests/exam-attempt"
import { ExamLockdown } from "@/components/learning/tests/exam-lockdown"
import { MistakeReview } from "@/components/learning/tests/test-review"
import { ConsentGate } from "@/components/learning/consent"
import { ExamWatermark } from "@/components/learning/tests/exam-watermark"
import { clientIp, studentCode } from "@/lib/exam/watermark"
import { hasConsent } from "@/lib/consent"
import { vi } from "@/lib/i18n/vi"
import { findLanguage } from "@/lib/languages"
import { withRequestLocale } from "@/lib/i18n/server"
import { getStudentTestStatus, reviewOpen, timeRanOut } from "@/lib/tests/grading"
import { createClient } from "@/lib/supabase/server"

const t = vi.tests.student
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** M7-04: every published test is taken here (exam session, sections, autosave). RLS limits tests to the student's groups. */
export default async function StudentExam({ params }: { params: Promise<{ id: string }> }) {
  return withRequestLocale(async () => {
  const { id } = await params
  if (!UUID_RE.test(id)) notFound()
  const db = await createClient()
  const {
    data: { user },
  } = await db.auth.getUser()
  if (!user) notFound()
  const [test, attempt, exam] = await Promise.all([
    db.from("tests").select("id,group_id,title,description,due_date,time_limit_mins,lockdown,violation_policy,max_violations").eq("id", id).eq("is_published", true).maybeSingle(),
    db.from("test_attempts").select("id,status").eq("test_id", id).eq("student_id", user.id).maybeSingle(),
    db.from("exam_sessions").select("status,deadline,violations").eq("test_id", id).eq("student_id", user.id).maybeSingle(),
  ])
  if (test.error || attempt.error || exam.error) throw new Error(t.loadError)
  if (!test.data) notFound()
  const group = attempt.data ? null : await db.from("groups").select("language").eq("id", test.data.group_id).maybeSingle()
  const lang = findLanguage(group?.data?.language ?? "")?.code
  // M8-01 (rule 13): a proctored exam opens only after the student agreed to the current telemetry text.
  const needsConsent = !attempt.data && test.data.lockdown !== "off" && !(await hasConsent(db, user.id, "exam_telemetry"))

  const autoSubmitted = test.data.violation_policy === "submit" && (exam.data?.violations ?? 0) >= test.data.max_violations
  const status = getStudentTestStatus(test.data, attempt.data)

  const showReview = Boolean(attempt.data && reviewOpen(attempt.data.status, test.data.due_date))
  const lock = showReview ? await db.rpc("active_test_lock") : null // rule 12: another test may be open
  // RLS opens a question hint only once its test is over for this student.
  // shortcut: newest 200 of the class, not of this test; filter by question id if a class ever writes more.
  const hints = showReview ? await db.from("lesson_hints").select("id,body,material_id,question_id").eq("group_id", test.data.group_id)
    .not("question_id", "is", null).order("created_at", { ascending: false }).limit(200) : null
  if (lock?.error || hints?.error) throw new Error(t.loadError)

  return (
    <main className="learn-page">
      <PageIntro title={test.data.title}>{test.data.description}</PageIntro>
      <p className="learn-subtle">
        {test.data.due_date ? t.due(dateLabel(test.data.due_date, true)) : t.noDue} ·{" "}
        {test.data.time_limit_mins ? t.limit(test.data.time_limit_mins) : t.noLimit}
      </p>
      {attempt.data ? (
        <>
          {autoSubmitted && <p className="learn-feedback" role="alert">{vi.lockdown.submitted}</p>}
          <p className="learn-feedback" role="status">{vi.tests.taking.alreadySubmitted}</p>
          {showReview ? <MistakeReview attemptId={attempt.data.id} groupId={test.data.group_id} examLocked={Boolean(lock?.data)} hints={hints?.data ?? []} />
            : <p className="learn-subtle">{test.data.due_date ? vi.tests.review.notYet : vi.tests.review.noDue}</p>}
        </>
      ) : exam.data?.status === "locked" ? (
        <p className="learn-msg" data-error="true" role="alert">{vi.lockdown.locked}</p>
      ) : timeRanOut(exam.data) && !needsConsent ? (
        <SubmitSaved testId={test.data.id} />
      ) : timeRanOut(exam.data) ? (
        <ConsentGate kind="exam_telemetry" />
      ) : status === "overdue" ? (
        <p className="learn-msg" data-error="true" role="status">{t.status.overdue}</p>
      ) : needsConsent ? (
        <ConsentGate kind="exam_telemetry" />
      ) : test.data.lockdown === "off" ? (
        <ExamAttempt testId={test.data.id} lang={lang} />
      ) : (
        <ExamLockdown policy={test.data.violation_policy}>
          <ExamWatermark code={studentCode(user.id)} ip={clientIp(await headers())} />
          <ExamAttempt testId={test.data.id} lang={lang} />
        </ExamLockdown>
      )}
      <Link className="learn-link" href={`/student/tests?group=${test.data.group_id}`}>
        {vi.tests.taking.back}
      </Link>
    </main>
  )
  })
}
