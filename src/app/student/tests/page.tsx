import Link from "next/link"
import { ConsentToggle } from "@/components/learning/consent"
import { hasConsent } from "@/lib/consent"
import { classContext } from "@/lib/learning-data"
import { vi } from "@/lib/i18n/vi"
import { voiceEnabled } from "@/lib/speech/enabled"
import { GroupTabs, PageIntro, Empty } from "@/components/learning/common"
import {
  StudentTestCard,
  StudentTestStats,
  TestFilterNav,
  filterHref,
  type TestFilter,
} from "@/components/learning/tests/student-test-list"
import { getStudentTestStatus, summarizeStudentTests } from "@/lib/tests/grading"

const t = vi.tests.student

function resolveFilter(raw?: string): TestFilter {
  const normalized = raw?.trim().toLowerCase()
  return normalized === "todo" || normalized === "done" ? normalized : "all"
}

export default async function StudentTests({
  searchParams,
}: {
  searchParams: Promise<{ group?: string; filter?: string }>
}) {
  const params = await searchParams
  const { db, groups, group } = await classContext(params.group)
  const activeFilter = resolveFilter(params.filter)
  const {
    data: { user },
  } = await db.auth.getUser()

  const tests = group
    ? await db
        .from("tests")
        .select("id,group_id,title,description,due_date,time_limit_mins,is_published,created_at")
        .eq("group_id", group.id)
        .eq("is_published", true)
        .order("created_at", { ascending: false })
    : null

  const testRows = tests?.data ?? []
  const attempts =
    testRows.length && user
      ? await db
          .from("test_attempts")
          .select("id,test_id,auto_score,teacher_score,status,submitted_at")
          .in("test_id", testRows.map((row) => row.id))
          .eq("student_id", user.id)
      : null

  const voiceConsent = group && user ? await hasConsent(db, user.id, "voice_baseline") : false
  if (tests?.error || attempts?.error) throw new Error(t.loadError)

  const attemptRows = attempts?.data ?? []
  const now = new Date()
  const summary = summarizeStudentTests(testRows, attemptRows, now)
  const attemptByTestId = new Map(attemptRows.map((a) => [a.test_id, a]))
  const gradedCount = attemptRows.filter((a) => a.status === "graded").length
  const awaitingGradeCount = attemptRows.filter((a) => a.status === "submitted").length

  const enriched = testRows.map((test) => {
    const attempt = attemptByTestId.get(test.id)
    return { test, attempt, status: getStudentTestStatus(test, attempt, now) }
  })
  const filtered = enriched.filter(({ status }) =>
    activeFilter === "todo" ? status === "open" || status === "overdue"
    : activeFilter === "done" ? status === "graded" || status === "submitted"
    : true,
  )
  const ordered =
    activeFilter === "todo"
      ? [...filtered.filter((i) => i.status === "open"), ...filtered.filter((i) => i.status === "overdue")]
      : filtered

  return (
    <main className="learn-page">
      <PageIntro title={t.heading}>{t.intro}</PageIntro>
      <GroupTabs groups={groups} active={group?.id} href="/student/tests" />

      {group && (
        <>
          <StudentTestStats summary={summary} gradedCount={gradedCount} awaitingGradeCount={awaitingGradeCount} />
          <TestFilterNav groupId={group.id} active={activeFilter} summary={summary} todoCount={summary.pending + summary.overdue} />

          {!testRows.length ? (
            <Empty title={t.noneTitle} />
          ) : !ordered.length ? (
            <Empty title={activeFilter === "todo" ? t.noneTodo : t.noneDone}>
              <Link className="learn-link" href={filterHref(group.id, "all")}>
                {t.seeAll}
              </Link>
            </Empty>
          ) : (
            ordered.map(({ test, attempt, status }) => (
              <StudentTestCard key={test.id} test={test} attempt={attempt} status={status} />
            ))
          )}
          {(voiceEnabled() || voiceConsent) && <ConsentToggle kind="voice_baseline" granted={voiceConsent} />}
        </>
      )}
    </main>
  )
}
