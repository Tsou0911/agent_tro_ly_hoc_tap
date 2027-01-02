import Link from "next/link"
import { ArrowRight, AudioLines, BookOpenCheck, MessagesSquare, NotebookPen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { classContext, mondayInVietnam, openAims } from "@/lib/learning-data"
import { GroupTabs, PageIntro, dateLabel } from "@/components/learning/common"
import { Progress } from "@/components/learning/progress"
import { SkillMastery } from "@/components/learning/mastery"
import { ReflectionForm } from "@/components/learning/reflection"
import { StudyPlan } from "@/components/learning/study-plan"
import { AssistantDrawer } from "@/components/learning/assistant-drawer"
import { ClassSubNav, StudentClassesOverview } from "@/components/learning/student-dashboard"
import { computeClassSummaries } from "@/components/learning/student-dashboard-data"
import { isPlanItemDone, vnDate } from "@/lib/progress/planner"
import { vi } from "@/lib/i18n/vi"
import { withRequestLocale } from "@/lib/i18n/server"

export default async function StudentPage({ searchParams }: { searchParams: Promise<{ group?: string }> }) {
  return withRequestLocale(async () => {
    const params = await searchParams
    const requestedGroup = params.group?.trim() || undefined
    const { db, groups, group } = await classContext(requestedGroup)
    const { data: { user } } = await db.auth.getUser()

    // Overview dashboard when no specific ?group= is selected (or when student has 0 classes).
    const selectedGroup = requestedGroup ? groups.find(g => g.id === requestedGroup) : undefined
    if (!selectedGroup) {
      const groupIds = groups.map(g => g.id)
      const [testsRes, attemptsRes, materialsRes, completionsRes, aimsRes, lockRes, selfAttemptsRes, joinedRes] =
        user
          ? await Promise.all([
              groupIds.length
                ? db.from("tests").select("id,group_id,title,due_date,created_at").in("group_id", groupIds).eq("is_published", true)
                : Promise.resolve({ data: [], error: null }),
              groupIds.length
                ? db.from("test_attempts").select("test_id,status,submitted_at").eq("student_id", user.id)
                : Promise.resolve({ data: [], error: null }),
              groupIds.length
                ? db.from("materials").select("id,group_id,title,release_at,created_at").in("group_id", groupIds)
                : Promise.resolve({ data: [], error: null }),
              groupIds.length
                ? db.from("material_completions").select("material_id,group_id").eq("student_id", user.id).in("group_id", groupIds)
                : Promise.resolve({ data: [], error: null }),
              openAims(db, groupIds, user.id),
              db.rpc("active_test_lock"),
              db.from("exercise_attempts").select("id,exercise_set_id,score,submitted_at", { count: "exact" }).eq("domain", "self_learning").eq("student_id", user.id).order("submitted_at", { ascending: false }).limit(20),
              db.from("memberships").select("group_id,joined_at").eq("student_id", user.id).eq("status", "active"),
            ])
          : [null, null, null, null, null, null, null, null]

      if (testsRes?.error || attemptsRes?.error || materialsRes?.error || completionsRes?.error || aimsRes?.error || lockRes?.error || selfAttemptsRes?.error || joinedRes?.error) {
        throw new Error(vi.studentHome.loadFailed)
      }

      const selfAttempts = selfAttemptsRes?.data ?? []
      const selfSetIds = [...new Set(selfAttempts.flatMap((row) => row.exercise_set_id ?? []))]
      // S2-13: writing and speaking tasks have no real score, so their sets stay out of the average.
      const openRes = selfSetIds.length > 0
        ? await db.from("questions").select("exercise_set_id").eq("domain", "self_learning").eq("question_type", "open_response").in("exercise_set_id", selfSetIds)
        : null
      const openSets = new Set((openRes?.data ?? []).map((q) => q.exercise_set_id))
      const scored = selfAttempts.filter((row) => !row.exercise_set_id || !openSets.has(row.exercise_set_id))
      const selfAvg = scored.length > 0
        ? Math.round(scored.reduce((sum, row) => sum + Number(row.score ?? 0), 0) / scored.length)
        : null // only writing or speaking so far: no score to show

      const { classes, urgent } = computeClassSummaries({
        groups,
        tests: testsRes?.data ?? [],
        attempts: attemptsRes?.data ?? [],
        materials: materialsRes?.data ?? [],
        completions: completionsRes?.data ?? [],
        aims: aimsRes?.data ?? [],
        joined: joinedRes?.data ?? [],
      })

      return (
        <main className="learn-page">
          <PageIntro title={vi.workspace.overview}>{vi.studentV2.dashboard.intro}</PageIntro>
          <section className="learn-box" aria-label={vi.selfLearn.overviewCardTitle}>
            <div className="learn-row">
              <div className="learn-list">
                <h2 className="inline-flex items-center gap-2">
                  <BookOpenCheck size={18} aria-hidden="true" /> {vi.selfLearn.overviewCardTitle}
                </h2>
                <p className="learn-subtle">
                  {selfAttempts.length > 0
                    ? vi.selfLearn.overviewCardStats(selfAttemptsRes?.count ?? selfAttempts.length, selfAvg)
                    : vi.selfLearn.overviewCardEmpty}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm">
                  <Link href="/student/self-learn">
                    {vi.selfLearn.overviewOpenSelfLearn} <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href="/student/classes">{vi.selfLearn.overviewOpenClasses}</Link>
                </Button>
              </div>
            </div>
          </section>
          <StudentClassesOverview classes={classes} urgent={urgent} />
          {groups.length > 0 && <AssistantDrawer groups={groups} locked={Boolean(lockRes?.data)} />}
        </main>
      )
    }

    const activeGroup = selectedGroup ?? group
    const week = mondayInVietnam()
    const [aims, reflection, history, mastery, lock, member] =
      activeGroup && user
        ? await Promise.all([
            db.from("aims").select("*").eq("group_id", activeGroup.id).order("end_date", { ascending: false }),
            db.from("weekly_reflections").select("*").eq("group_id", activeGroup.id).eq("student_id", user.id).eq("week_start", week).maybeSingle(),
            db.from("weekly_reflections").select("week_start,strengths,weaknesses,next_week_action,plan_goals").eq("group_id", activeGroup.id).eq("student_id", user.id).lt("week_start", week).order("week_start", { ascending: false }).limit(8),
            db.from("skill_mastery").select("skill,mastery_prob,updated_at").eq("group_id", activeGroup.id).eq("student_id", user.id),
            db.rpc("active_test_lock"),
            db.from("memberships").select("joined_at").eq("group_id", activeGroup.id).eq("student_id", user.id).maybeSingle(),
          ])
        : [null, null, null, null, null, null]

    if (aims?.error || reflection?.error || history?.error || mastery?.error || lock?.error || member?.error) {
      throw new Error(vi.studentHome.loadFailed)
    }
    // An aim that was over before the student joined is not one they missed.
    const ownAims = (aims?.data ?? []).filter((aim) => aim.end_date >= vnDate(member?.data?.joined_at ?? 0))

    const plan = activeGroup && user ? await studyPlan(db, activeGroup.id, user.id, week) : []

    return (
      <main className="learn-page">
        <PageIntro title={activeGroup.name}>{vi.studentHome.intro}</PageIntro>
        <ClassSubNav groupId={activeGroup.id} current="overview" />
        {groups.length > 1 && <GroupTabs groups={groups} active={activeGroup.id} href="/student" />}
        {activeGroup && user && (
          <>
            <div className="learn-two">
              <section className="learn-box">
                <h2>{vi.studentHome.aims}</h2>
                <Progress aims={ownAims} students={[{ id: user.id, name: vi.studentHome.progress }]} />
              </section>
              <ReflectionForm key={activeGroup.id + week} groupId={activeGroup.id} row={reflection?.data ?? null} week={week} />
            </div>
            <StudyPlan groupId={activeGroup.id} rows={plan} today={vnDate(Date.now())} />
            <SkillMastery rows={mastery?.data ?? []} />
            <section className="learn-box">
              <h2>{vi.studentHome.doHeading}</h2>
              {[
                { url: "materials", icon: MessagesSquare, title: vi.studentV2.dashboard.quickMaterials, desc: vi.studentHome.askMaterialsDescription },
                { url: "practice", icon: AudioLines, title: vi.studentHome.skills, desc: vi.studentHome.skillsDescription },
                { url: "tests", icon: NotebookPen, title: vi.studentHome.tests, desc: vi.studentHome.testsDescription },
              ].map(({ url, icon: Icon, title, desc }) => (
                <Link key={url} className="learn-item learn-nav-row" href={`/student/${url}?group=${activeGroup.id}`}>
                  <Icon size={20} />
                  <div>
                    <h3>{title}</h3>
                    <p className="learn-subtle">{desc}</p>
                  </div>
                </Link>
              ))}
            </section>
            {!!history?.data?.length && (
              <details className="learn-box learn-details">
                <summary>{vi.studentHome.previousWeeks}</summary>
                {history.data.map(r => (
                  <article className="learn-item" key={r.week_start}>
                    <strong>{vi.studentHome.weekOf}{dateLabel(r.week_start)}</strong>
                    {Array.isArray(r.plan_goals) && <p>{r.plan_goals.filter(x => typeof x === "string").join(" · ")}</p>}
                    {r.strengths && <p>{vi.studentHome.strengths}{r.strengths}</p>}
                    {r.weaknesses && <p>{vi.studentHome.weaknesses}{r.weaknesses}</p>}
                    {r.next_week_action && <p>{vi.studentHome.nextWeek}{r.next_week_action}</p>}
                  </article>
                ))}
              </details>
            )}
            <AssistantDrawer groupId={activeGroup.id} language={activeGroup.language} locked={Boolean(lock?.data)} />
          </>
        )}
      </main>
    )
  })
}

/** M8-11: this week's plan items with titles and done marks (events and completions read through the student's RLS). */
async function studyPlan(
  db: Awaited<ReturnType<typeof classContext>>["db"],
  groupId: string,
  studentId: string,
  week: string,
) {
  const items = await db
    .from("study_plan_items")
    .select("day,skill,minutes,material_id")
    .eq("group_id", groupId)
    .eq("student_id", studentId)
    .eq("week_start", week)
    .order("day")
  if (items.error) throw new Error(vi.studentHome.loadFailed)
  if (!items.data.length) return []
  const ids = items.data.flatMap(i => (i.material_id ? [i.material_id] : []))
  const [events, completions, titles] = await Promise.all([
    db
      .from("activity_events")
      .select("event_type,created_at")
      .eq("group_id", groupId)
      .eq("student_id", studentId)
      .gte("created_at", new Date(Date.parse(week + "T00:00:00+07:00")).toISOString()),
    db.from("material_completions").select("material_id").eq("student_id", studentId).eq("group_id", groupId),
    ids.length ? db.from("materials").select("id,title").in("id", ids) : Promise.resolve({ data: [], error: null }),
  ])
  if (events.error || completions.error || titles.error) throw new Error(vi.studentHome.loadFailed)
  const done = new Set((completions.data ?? []).map(c => c.material_id))
  const title = new Map((titles.data ?? []).map(m => [m.id, m.title]))
  return items.data.map(i => ({
    day: i.day,
    skill: i.skill,
    minutes: i.minutes,
    title: i.material_id ? title.get(i.material_id) ?? null : null,
    done: isPlanItemDone(i, events.data ?? [], done),
  }))
}
