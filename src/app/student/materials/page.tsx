import { classContext } from "@/lib/learning-data"
import { vi } from "@/lib/i18n/vi"
import { withRequestLocale } from "@/lib/i18n/server"
import { GroupTabs, PageIntro } from "@/components/learning/common"
import { MaterialsBrowser, type StudentMaterialItem } from "@/components/learning/material-workspace"
import { ClassSubNav } from "@/components/learning/student-dashboard"
import type { PracticeKeywordItem, PracticeQuestionItem } from "@/lib/ai/practice-set"
import type { WeakPoint } from "@/lib/progress/weak-points"

const P = vi.pages.materials

/** M6-06 + Student V2: in-app PDF & interactive highlight/note reader with unified AI companion. */
export default async function MaterialsPage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string; open?: string }>
}) {
  return withRequestLocale(async () => {
    const params = await searchParams
    const { db, groups, group } = await classContext(params.group)
    const { data: { user } } = await db.auth.getUser()

    const [list, metaRows, hints, memory, sets, lock] = group
      ? await Promise.all([
          db.rpc("my_materials", { p_group_id: group.id }),
          db.from("materials").select("id,file_type").eq("group_id", group.id),
          db.from("lesson_hints").select("id,body,material_id,question_id").eq("group_id", group.id).is("question_id", null).order("created_at", { ascending: false }).limit(200),
          db.from("student_memory").select("explain_style,use_weak_points,weak_points").eq("group_id", group.id).maybeSingle(),
          db.from("practice_sets").select("material_id,kind,items").eq("group_id", group.id).eq("status", "published"),
          db.rpc("active_test_lock"),
        ])
      : [null, null, null, null, null, null]

    if (list?.error || hints?.error || sets?.error || lock?.error) throw new Error(P.loadError)

    const rows = list?.data ?? []
    const fileTypes = new Map((metaRows?.data ?? []).map(r => [r.id, r.file_type]))
    const paths = rows.flatMap(m => (m.file_url ? [m.file_url] : []))
    // Student's own client: Storage RLS (M6-03) only signs objects of materials visible to them.
    const signed = paths.length ? await db.storage.from("materials").createSignedUrls(paths, 3600) : null
    const urls = new Map(
      (signed?.data ?? []).flatMap(item => (item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : [])),
    )

    const practiceSets: Record<string, { questions: PracticeQuestionItem[]; keywords: PracticeKeywordItem[] }> = {}
    for (const row of sets?.data ?? []) {
      const bucket = practiceSets[row.material_id] ?? (practiceSets[row.material_id] = { questions: [], keywords: [] })
      if (row.kind === "questions" && Array.isArray(row.items)) bucket.questions = row.items as PracticeQuestionItem[]
      if (row.kind === "keywords" && Array.isArray(row.items)) bucket.keywords = row.items as PracticeKeywordItem[]
    }

    const items: StudentMaterialItem[] = rows.map(m => ({
      id: m.id,
      title: m.title,
      kind: m.kind,
      fileType: fileTypes.get(m.id) ?? "",
      fileUrl: m.file_url,
      signedUrl: m.file_url ? urls.get(m.file_url) : undefined,
      unlocked: m.unlocked,
      completed: m.completed,
      durationSeconds: m.duration_seconds,
      releaseAt: m.release_at,
      prerequisiteTitle: m.prerequisite_title,
    }))

    const examLocked = Boolean(lock?.data)

    return (
      <main className="learn-page">
        <PageIntro title={P.heading}>{P.intro}</PageIntro>
        {group && <ClassSubNav groupId={group.id} current="materials" />}
        {groups.length > 1 && <GroupTabs groups={groups} active={group?.id} href="/student/materials" />}
        {group && (
          <MaterialsBrowser
            key={group.id}
            groupId={group.id}
            userId={user?.id ?? ""}
            language={group.language}
            items={items}
            practiceSets={practiceSets}
            hints={hints?.data ?? []}
            memory={
              memory?.error
                ? undefined
                : memory?.data
                  ? { ...memory.data, weak_points: memory.data.weak_points as WeakPoint[] }
                  : { explain_style: "steps", use_weak_points: true, weak_points: [] }
            }
            examLocked={examLocked}
            initialOpenId={params.open}
          />
        )}
      </main>
    )
  })
}
