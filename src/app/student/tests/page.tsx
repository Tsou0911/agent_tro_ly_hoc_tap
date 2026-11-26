import Link from "next/link"
import { classContext } from "@/lib/learning-data"
import { GroupTabs, PageIntro, Empty, dateLabel } from "@/components/learning/common"
import { TestAttempt } from "@/components/learning/tests"
import {
  getStudentTestStatus,
  summarizeStudentTests,
  type StudentTestStatus,
} from "@/lib/tests/grading"

type TestFilter = "all" | "todo" | "done"

const STATUS_BADGES: Record<StudentTestStatus, { label: string; className: string }> = {
  graded: {
    label: "Đã chấm",
    className: "learn-badge border border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  submitted: {
    label: "Chờ giáo viên chấm",
    className: "learn-badge border border-amber-200 bg-amber-50 text-amber-900",
  },
  overdue: {
    label: "Quá hạn",
    className: "learn-badge border border-red-200 bg-red-50 text-red-800",
  },
  open: {
    label: "Đang mở",
    className: "learn-badge border border-teal-200 bg-teal-50 text-teal-900",
  },
}

function resolveFilter(raw?: string): TestFilter {
  const normalized = raw?.trim().toLowerCase()
  if (normalized === "todo" || normalized === "done") return normalized
  return "all"
}

function filterHref(groupId: string, filter: TestFilter): string {
  const params = new URLSearchParams({ group: groupId, filter })
  return `/student/tests?${params.toString()}`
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
          .in(
            "test_id",
            testRows.map((t) => t.id),
          )
          .eq("student_id", user.id)
      : null

  if (tests?.error || attempts?.error) {
    throw new Error("Không tải được bài kiểm tra.")
  }

  const attemptRows = attempts?.data ?? []
  const now = new Date()
  const summary = summarizeStudentTests(testRows, attemptRows, now)
  const attemptByTestId = new Map(attemptRows.map((a) => [a.test_id, a]))

  const gradedCount = attemptRows.filter((a) => a.status === "graded").length
  const awaitingGradeCount = attemptRows.filter((a) => a.status === "submitted").length
  const todoCount = summary.pending + summary.overdue

  const enrichedTests = testRows.map((t) => {
    const attempt = attemptByTestId.get(t.id)
    const status = getStudentTestStatus(t, attempt, now)
    return { test: t, attempt, status }
  })

  const filteredTests = enrichedTests.filter((item) => {
    if (activeFilter === "todo") return item.status === "open" || item.status === "overdue"
    if (activeFilter === "done") return item.status === "graded" || item.status === "submitted"
    return true
  })

  const orderedTests =
    activeFilter === "todo"
      ? [
          ...filteredTests.filter((item) => item.status === "open"),
          ...filteredTests.filter((item) => item.status === "overdue"),
        ]
      : filteredTests

  return (
    <main className="learn-page">
      <PageIntro title="Bài kiểm tra">
        Xem thời hạn, làm bài và theo dõi điểm của bạn.
      </PageIntro>
      <GroupTabs groups={groups} active={group?.id} href="/student/tests" />

      {group && (
        <>
          <section
            aria-label="Thống kê bài kiểm tra"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="learn-box">
              <span className="learn-subtle">Tổng bài kiểm tra</span>
              <div className="learn-kpi">
                <strong>{summary.total}</strong>
                <span>bài</span>
              </div>
              <p className="learn-subtle">Đã công bố trong lớp</p>
            </div>

            <div className="learn-box">
              <span className="learn-subtle">Cần làm</span>
              <div className="learn-kpi">
                <strong>{summary.pending}</strong>
                <span>đang mở</span>
              </div>
              <p className={summary.overdue > 0 ? "text-sm font-medium text-red-700" : "learn-subtle"}>
                {summary.overdue > 0
                  ? `${summary.overdue} bài quá hạn chưa nộp`
                  : "Không có bài quá hạn"}
              </p>
            </div>

            <div className="learn-box">
              <span className="learn-subtle">Đã nộp / Đã chấm</span>
              <div className="learn-kpi">
                <strong>{summary.completed}</strong>
                <span>/ {summary.total}</span>
              </div>
              <p className="learn-subtle">
                {awaitingGradeCount > 0
                  ? `${gradedCount} đã chấm · ${awaitingGradeCount} chờ chấm`
                  : `${gradedCount} bài đã có điểm`}
              </p>
            </div>

            <div className="learn-box">
              <span className="learn-subtle">Điểm TB đã chấm</span>
              <div className="learn-kpi">
                <strong>
                  {summary.averageGradedScore !== null ? summary.averageGradedScore : "—"}
                </strong>
                {summary.averageGradedScore !== null && <span>/ 100</span>}
              </div>
              <p className="learn-subtle">
                {gradedCount > 0 ? `Tính trên ${gradedCount} bài đã chấm` : "Chưa có bài đã chấm"}
              </p>
            </div>
          </section>

          <nav aria-label="Lọc bài kiểm tra" className="class-tabs">
            <Link
              href={filterHref(group.id, "all")}
              aria-current={activeFilter === "all" ? "page" : undefined}
            >
              Tất cả ({summary.total})
            </Link>
            <Link
              href={filterHref(group.id, "todo")}
              aria-current={activeFilter === "todo" ? "page" : undefined}
            >
              Chưa nộp ({todoCount})
            </Link>
            <Link
              href={filterHref(group.id, "done")}
              aria-current={activeFilter === "done" ? "page" : undefined}
            >
              Đã nộp / Đã chấm ({summary.completed})
            </Link>
          </nav>

          {!testRows.length ? (
            <Empty title="Chưa có bài kiểm tra được công bố" />
          ) : !orderedTests.length ? (
            <Empty
              title={
                activeFilter === "todo"
                  ? "Bạn không còn bài kiểm tra nào chưa nộp"
                  : "Chưa có bài kiểm tra nào đã nộp"
              }
            >
              <Link className="learn-link" href={filterHref(group.id, "all")}>
                Xem tất cả bài kiểm tra
              </Link>
            </Empty>
          ) : (
            orderedTests.map(({ test: t, attempt, status }) => {
              const badge = STATUS_BADGES[status]
              const finalScore = attempt ? attempt.teacher_score ?? attempt.auto_score : null
              return (
                <section key={t.id} className="learn-box">
                  <div className="learn-row">
                    <h2>{t.title}</h2>
                    <span className={badge.className}>{badge.label}</span>
                  </div>
                  {t.description && <p className="learn-wrap">{t.description}</p>}
                  <p className="learn-subtle">
                    {t.due_date ? "Hạn nộp " + dateLabel(t.due_date, true) : "Không có hạn nộp"} ·{" "}
                    {t.time_limit_mins
                      ? t.time_limit_mins + " phút kể từ lúc bắt đầu"
                      : "Không giới hạn thời gian"}
                  </p>
                  {attempt ? (
                    <div className="learn-feedback">
                      <strong>
                        {attempt.status === "graded" ? "Điểm toàn bài" : "Điểm tự động tạm tính"}:{" "}
                        {finalScore}/100
                      </strong>
                      <p>
                        Đã nộp {dateLabel(attempt.submitted_at, true)}
                        {attempt.status === "submitted" && " · Đang chờ giáo viên chấm."}
                        {attempt.status === "graded" &&
                          attempt.teacher_score !== null &&
                          attempt.teacher_score !== attempt.auto_score &&
                          ` · Điểm trắc nghiệm/tự động: ${attempt.auto_score}/100.`}
                      </p>
                    </div>
                  ) : (
                    user && <TestAttempt id={t.id} userId={user.id} due={t.due_date} />
                  )}
                </section>
              )
            })
          )}
        </>
      )}
    </main>
  )
}
