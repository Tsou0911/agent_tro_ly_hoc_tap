import Link from "next/link";
import { BookOpen, CalendarClock, MessagesSquare, UsersRound } from "lucide-react";
import { classContext } from "@/lib/learning-data";
import { daysLeft } from "@/lib/progress/aims";
import { CreateClass, InviteActions } from "@/components/learning/groups";
import { PageIntro, Empty, dateLabel } from "@/components/learning/common";
import { vi } from "@/lib/i18n/vi";

const GROUP_QUICK_TABS = [
  { tab: "members", label: "Thành viên" },
  { tab: "aims", label: "Mục tiêu" },
  { tab: "materials", label: "Tài liệu" },
  { tab: "tests", label: "Bài kiểm tra" },
  { tab: "questions", label: "Câu hỏi" },
  { tab: "progress", label: "Tiến độ" },
] as const;

export default async function TeacherPage() {
  const { db, groups } = await classContext();
  const ids = groups.map((g) => g.id);
  const now = new Date();
  const nowIso = now.toISOString();
  const todayVn = new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

  const [members, tests, attempts, profiles, escalations, aims] = await Promise.all([
    ids.length
      ? db.from("memberships").select("group_id,student_id,joined_at").in("group_id", ids)
      : Promise.resolve({ data: [], error: null }),
    ids.length
      ? db
          .from("tests")
          .select("id,group_id,title,due_date")
          .eq("is_published", true)
          .lt("due_date", nowIso)
          .in("group_id", ids)
          .order("due_date", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    ids.length
      ? db.from("test_attempts").select("test_id,student_id")
      : Promise.resolve({ data: [], error: null }),
    ids.length
      ? db.from("profiles").select("id,full_name").eq("role", "student")
      : Promise.resolve({ data: [], error: null }),
    ids.length
      ? db
          .from("escalations")
          .select("id,group_id,question,student_id,created_at")
          .eq("status", "open")
          .in("group_id", ids)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    ids.length
      ? db.from("aims").select("*").in("group_id", ids).gte("end_date", todayVn)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if ([members, tests, attempts, profiles, escalations, aims].some((q) => q.error)) {
    throw new Error(vi.groups.errors.overviewUnavailable);
  }

  const memberRows = members.data ?? [];
  const openEscalations = escalations.data ?? [];
  const activeAims = (aims.data ?? []).filter((aim) => daysLeft(aim, now) > 0);

  const names = new Map(
    (profiles.data ?? []).map((p) => [p.id, p.full_name || vi.teacherGroups.unnamedStudent]),
  );
  const groupNames = new Map(groups.map((g) => [g.id, g.name]));
  const done = new Set((attempts.data ?? []).map((a) => `${a.test_id}/${a.student_id}`));

  const late = (tests.data ?? []).flatMap((t) =>
    memberRows
      .filter(
        (m) =>
          m.group_id === t.group_id &&
          t.due_date &&
          Date.parse(m.joined_at) <= Date.parse(t.due_date) &&
          !done.has(`${t.id}/${m.student_id}`),
      )
      .map((m) => ({
        student: names.get(m.student_id) || vi.teacherGroups.unnamedStudent,
        test: t,
      })),
  );

  const memberCountByGroup = new Map<string, number>();
  for (const row of memberRows) {
    memberCountByGroup.set(row.group_id, (memberCountByGroup.get(row.group_id) ?? 0) + 1);
  }

  const activeAimCountByGroup = new Map<string, number>();
  for (const row of activeAims) {
    activeAimCountByGroup.set(row.group_id, (activeAimCountByGroup.get(row.group_id) ?? 0) + 1);
  }

  const openQuestionCountByGroup = new Map<string, number>();
  for (const row of openEscalations) {
    openQuestionCountByGroup.set(
      row.group_id,
      (openQuestionCountByGroup.get(row.group_id) ?? 0) + 1,
    );
  }

  const uniqueStudents = new Set(memberRows.map((m) => m.student_id)).size;

  const metrics = [
    { Icon: BookOpen, value: groups.length, label: vi.teacherGroups.classes },
    { Icon: UsersRound, value: uniqueStudents, label: vi.teacherGroups.students },
    { Icon: MessagesSquare, value: openEscalations.length, label: "Câu hỏi chờ trả lời" },
    { Icon: CalendarClock, value: late.length, label: vi.teacherGroups.overdue },
  ];

  return (
    <main className="learn-page">
      <PageIntro title={vi.teacherGroups.heading}>{vi.teacherGroups.intro}</PageIntro>

      <div className="learn-grid">
        {metrics.map(({ Icon, value, label }) => (
          <div className="learn-box" key={label}>
            <Icon size={22} />
            <div className="learn-kpi">
              <strong>{value}</strong>
              {label}
            </div>
          </div>
        ))}
      </div>

      <div className="learn-two">
        <section className="learn-box">
          <h2>{vi.teacherGroups.classList}</h2>
          {!groups.length && (
            <Empty title={vi.teacherGroups.createFirstTitle}>
              {vi.teacherGroups.createFirstBody}
            </Empty>
          )}
          {groups.map((g) => {
            const memberCount = memberCountByGroup.get(g.id) ?? 0;
            const activeAimCount = activeAimCountByGroup.get(g.id) ?? 0;
            const openQuestionCount = openQuestionCountByGroup.get(g.id) ?? 0;

            return (
              <article className="learn-item" key={g.id}>
                <Link className="learn-question learn-card-link" href={`/teacher/groups/${g.id}`}>
                  <div className="learn-row">
                    <h3>{g.name}</h3>
                    <span className="learn-badge">{g.language}</span>
                  </div>
                  <p className="learn-subtle">
                    {memberCount}
                    {vi.teacherGroups.studentCount}
                    {g.join_code}
                  </p>
                  <div className="learn-actions">
                    <span className="learn-badge">{memberCount} thành viên</span>
                    <span className="learn-badge">{activeAimCount} mục tiêu</span>
                    <span
                      className={`learn-badge ${
                        openQuestionCount > 0
                          ? "border-amber-200 bg-amber-50 text-amber-900"
                          : ""
                      }`}
                    >
                      {openQuestionCount} câu hỏi chờ
                    </span>
                  </div>
                </Link>

                <nav aria-label={`Truy cập nhanh ${g.name}`} className="learn-actions">
                  {GROUP_QUICK_TABS.map(({ tab, label }) => (
                    <Link
                      key={tab}
                      href={`/teacher/groups/${g.id}?tab=${tab}`}
                      className="rounded-full border border-[#d4dfd6] bg-white px-2.5 py-1 text-xs font-medium text-[#183e38] transition-colors hover:bg-[#f2f6f1]"
                    >
                      {label}
                    </Link>
                  ))}
                </nav>

                <InviteActions code={g.join_code} name={g.name} />
              </article>
            );
          })}
        </section>

        <section className="learn-box">
          <h2>{vi.teacherGroups.createNew}</h2>
          <CreateClass />
        </section>
      </div>

      <div className="learn-grid">
        <section className="learn-box">
          <div className="learn-row">
            <h2>Câu hỏi cần giải đáp</h2>
            {openEscalations.length > 0 && (
              <span className="learn-badge border-amber-200 bg-amber-50 text-amber-900">
                {openEscalations.length} chờ trả lời
              </span>
            )}
          </div>
          {openEscalations.length ? (
            openEscalations.map((item) => {
              const studentName = names.get(item.student_id) || vi.teacherGroups.unnamedStudent;
              const groupName = groupNames.get(item.group_id) || vi.teacherGroups.classes;

              return (
                <article className="learn-item" key={item.id}>
                  <div className="learn-row">
                    <strong>{studentName}</strong>
                    <span className="learn-subtle">{dateLabel(item.created_at, true)}</span>
                  </div>
                  <p className="learn-wrap">{item.question}</p>
                  <Link
                    href={`/teacher/groups/${item.group_id}?tab=questions`}
                    className="learn-link"
                  >
                    Trả lời tại {groupName}
                  </Link>
                </article>
              );
            })
          ) : (
            <Empty title="Chưa có câu hỏi chờ trả lời">
              Câu hỏi sinh viên chuyển từ gia sư AI sẽ xuất hiện tại đây.
            </Empty>
          )}
        </section>

        <section className="learn-box">
          <h2>{vi.teacherGroups.lateTitle}</h2>
          {late.length ? (
            late.map(({ student, test }, i) => (
              <div className="learn-item" key={test.id + i}>
                <strong>
                  {student} · {test.title}
                </strong>
                <Link href={`/teacher/tests?group=${test.group_id}`} className="learn-link">
                  {groupNames.get(test.group_id)}
                </Link>
                {test.due_date && (
                  <span className="learn-subtle">
                    {vi.teacherGroups.lateDue} {dateLabel(test.due_date, true)}
                  </span>
                )}
              </div>
            ))
          ) : (
            <Empty title={vi.teacherGroups.noLate} />
          )}
        </section>
      </div>
    </main>
  );
}
