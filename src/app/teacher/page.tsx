import { BookOpen, CalendarClock, MessagesSquare, UsersRound } from "lucide-react";
import { classContext } from "@/lib/learning-data";
import { daysLeft } from "@/lib/progress/aims";
import { countBy, lateSubmissions } from "@/lib/progress/overview";
import { CreateClass } from "@/components/learning/groups";
import { PageIntro, Empty } from "@/components/learning/common";
import { ClassCard, LateList, OpenQuestions } from "@/components/learning/teacher-overview";
import { vi } from "@/lib/i18n/vi";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";

const t = vi.teacherGroups;
const none = Promise.resolve({ data: [], error: null });

export default async function TeacherPage() {
  const { db, groups } = await classContext();
  const { data: { user } } = await db.auth.getUser();
  const ids = groups.map((g) => g.id);
  const now = new Date();
  const nowIso = now.toISOString();
  const todayVn = new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
  const has = ids.length > 0;

  const [members, tests, attempts, profiles, escalations, aims, aiKey] = await Promise.all([
    has ? db.from("memberships").select("group_id,student_id,joined_at").eq("status", "active").in("group_id", ids) : none,
    has
      ? db
          .from("tests")
          .select("id,group_id,title,due_date")
          .eq("is_published", true)
          .lt("due_date", nowIso)
          .in("group_id", ids)
          .order("due_date", { ascending: false })
      : none,
    has ? db.from("test_attempts").select("test_id,student_id") : none,
    has ? db.from("profiles").select("id,full_name").eq("role", "student") : none,
    has
      ? db
          .from("escalations")
          .select("id,group_id,question,student_id,created_at")
          .eq("status", "open")
          .in("group_id", ids)
          .order("created_at", { ascending: false })
      : none,
    has ? db.from("aims").select("*").in("group_id", ids).gte("end_date", todayVn) : none,
    // Key status for the banner; the table is server-only, so the admin client reads just this column.
    user ? createAdminClient().from("teacher_llm_settings").select("status").eq("teacher_id", user.id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  const keyStatus = aiKey.data?.status;

  if ([members, tests, attempts, profiles, escalations, aims].some((q) => q.error)) {
    throw new Error(vi.groups.errors.overviewUnavailable);
  }

  const memberRows = members.data ?? [];
  const openEscalations = escalations.data ?? [];
  const activeAims = (aims.data ?? []).filter((aim) => daysLeft(aim, now) > 0);
  const names = new Map((profiles.data ?? []).map((p) => [p.id, p.full_name || t.unnamedStudent]));
  const nameOf = (id: string) => names.get(id) || t.unnamedStudent;
  const groupNames = new Map(groups.map((g) => [g.id, g.name]));

  const late = lateSubmissions(tests.data ?? [], memberRows, attempts.data ?? []).map(({ studentId, test }) => ({
    student: nameOf(studentId),
    groupName: groupNames.get(test.group_id),
    test,
  }));
  const memberCount = countBy(memberRows, (r) => r.group_id);
  const aimCount = countBy(activeAims, (r) => r.group_id);
  const questionCount = countBy(openEscalations, (r) => r.group_id);

  const metrics = [
    { Icon: BookOpen, value: groups.length, label: t.classes },
    { Icon: UsersRound, value: new Set(memberRows.map((m) => m.student_id)).size, label: t.students },
    { Icon: MessagesSquare, value: openEscalations.length, label: t.openQuestions },
    { Icon: CalendarClock, value: late.length, label: t.overdue },
  ];

  return (
    <main className="learn-page">
      <PageIntro title={t.heading}>{t.intro}</PageIntro>
      {(keyStatus === "invalid" || keyStatus === "quota_exhausted") && (
        <p className="learn-msg" data-error="true" role="alert">
          {keyStatus === "invalid" ? vi.aiSettings.bannerInvalid : vi.aiSettings.bannerQuota}{" "}
          <Link className="learn-link" href="/teacher/ai">{vi.aiSettings.bannerAction}</Link>
        </p>
      )}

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
          <h2>{t.classList}</h2>
          {!groups.length && <Empty title={t.createFirstTitle}>{t.createFirstBody}</Empty>}
          {groups.map((g) => (
            <ClassCard
              key={g.id}
              group={{
                ...g,
                memberCount: memberCount.get(g.id) ?? 0,
                activeAimCount: aimCount.get(g.id) ?? 0,
                openQuestionCount: questionCount.get(g.id) ?? 0,
              }}
            />
          ))}
        </section>

        <section className="learn-box">
          <h2>{t.createNew}</h2>
          <CreateClass />
        </section>
      </div>

      <div className="learn-grid">
        <OpenQuestions
          items={openEscalations.map((item) => ({
            ...item,
            studentName: nameOf(item.student_id),
            groupName: groupNames.get(item.group_id) || t.classes,
          }))}
        />
        <LateList items={late} />
      </div>
    </main>
  );
}
