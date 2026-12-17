import Link from "next/link"
import { notFound } from "next/navigation"
import { PageIntro, dateLabel } from "@/components/learning/common"
import { ExamAttempt } from "@/components/learning/tests/exam-attempt"
import { vi } from "@/lib/i18n/vi"
import { createClient } from "@/lib/supabase/server"

const t = vi.tests.student
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** M7-04: every published test is taken here (exam session, sections, autosave). RLS limits tests to the student's groups. */
export default async function StudentExam({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!UUID_RE.test(id)) notFound()
  const db = await createClient()
  const {
    data: { user },
  } = await db.auth.getUser()
  if (!user) notFound()
  const [test, attempt] = await Promise.all([
    db.from("tests").select("id,group_id,title,description,due_date,time_limit_mins").eq("id", id).eq("is_published", true).maybeSingle(),
    db.from("test_attempts").select("id").eq("test_id", id).eq("student_id", user.id).maybeSingle(),
  ])
  if (test.error || attempt.error) throw new Error(t.loadError)
  if (!test.data) notFound()

  return (
    <main className="learn-page">
      <PageIntro title={test.data.title}>{test.data.description}</PageIntro>
      <p className="learn-subtle">
        {test.data.due_date ? t.due(dateLabel(test.data.due_date, true)) : t.noDue} ·{" "}
        {test.data.time_limit_mins ? t.limit(test.data.time_limit_mins) : t.noLimit}
      </p>
      {attempt.data ? (
        <p className="learn-feedback" role="status">{vi.tests.taking.alreadySubmitted}</p>
      ) : (
        <ExamAttempt testId={test.data.id} />
      )}
      <Link className="learn-link" href={`/student/tests?group=${test.data.group_id}`}>
        {vi.tests.taking.back}
      </Link>
    </main>
  )
}
