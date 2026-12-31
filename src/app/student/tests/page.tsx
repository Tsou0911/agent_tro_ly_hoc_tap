import Link from "next/link"
import { ConsentToggle } from "@/components/learning/consent"
import { hasConsent } from "@/lib/consent"
import { classContext } from "@/lib/learning-data"
import { vi } from "@/lib/i18n/vi"
import { withRequestLocale } from "@/lib/i18n/server"
import { voiceEnabled } from "@/lib/speech/enabled"
import { AssistantDrawer } from "@/components/learning/assistant-drawer"
import { GroupTabs, PageIntro, Empty } from "@/components/learning/common"
import { ClassSubNav } from "@/components/learning/student-dashboard"
import {
  StudentTestCard,
  StudentTestStats,
  TestFilterNav,
  filterHref,
  type TestFilter,
} from "@/components/learning/tests/student-test-list"
import { getStudentTestStatus, summarizeStudentTests, timeRanOut } from "@/lib/tests/grading"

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
  return withRequestLocale(async () => {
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

  const [voiceConsent, lock, sessions] =
    group && user
      ? await Promise.all([hasConsent(db, user.id, "voice_baseline"), db.rpc("active_test_lock"),
          db.from("exam_sessions").select("test_id,status,deadline").eq("student_id", user.id).eq("status", "active")])
      : [false, null, null]
  if (tests?.error || attempts?.error || lock?.error || sessions?.error) throw new Error(t.loadError)

  const attemptRows = attempts?.data ?? []
  const now = new Date()
  const leftOpen = new Set((sessions?.data ?? []).filter((s) => timeRanOut(s, now)).map((s) => s.test_id))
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
      {group && <ClassSubNav groupId={group.id} current="tests" />}
      {groups.length > 1 && <GroupTabs groups={groups} active={group?.id} href="/student/tests" />}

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
              <StudentTestCard key={test.id} test={test} attempt={attempt} status={status} leftOpen={leftOpen.has(test.id)} />
            ))
          )}
          {(voiceEnabled() || voiceConsent) && <ConsentToggle kind="voice_baseline" granted={voiceConsent} />}
          <AssistantDrawer groupId={group.id} language={group.language} locked={Boolean(lock?.data)} />
        </>
      )}
    </main>
  )
  })
}
