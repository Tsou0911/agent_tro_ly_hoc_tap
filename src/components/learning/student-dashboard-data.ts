export const DUE_SOON_MS = 48 * 3600_000
export const NEW_WINDOW_MS = 7 * 24 * 3600_000

export interface DashboardGroup { id: string; name: string; language: string }
export interface DashboardTest { id: string; group_id: string; title: string; due_date: string | null; created_at: string }
export interface DashboardAttempt { test_id: string; status: string; submitted_at: string | null }
export interface DashboardMaterial { id: string; group_id: string; title: string; release_at: string | null; created_at: string }
export interface DashboardCompletion { material_id: string; group_id: string }
export interface DashboardAim { id: string; group_id: string; title: string; end_date: string | null }

export interface UrgentItem {
  kind: "overdue" | "due_soon"
  testId: string
  testTitle: string
  groupId: string
  groupName: string
  dueAt: string
  dueMs: number
}

export interface ClassSummary {
  group: DashboardGroup
  overdueCount: number
  dueSoonCount: number
  unsubmittedCount: number
  newItemsCount: number
  nextDeadline: { title: string; dueAt: string; dueMs: number } | null
}

function isAttemptSubmitted(a: DashboardAttempt | undefined): boolean {
  if (!a) return false
  return a.status === "submitted" || a.status === "graded" || Boolean(a.submitted_at)
}

/** Pure deterministic class deadline/new-item aggregator (safe for both Server Components and Vitest). */
export function computeClassSummaries(
  input: {
    groups: DashboardGroup[]
    tests: DashboardTest[]
    attempts: DashboardAttempt[]
    materials: DashboardMaterial[]
    completions: DashboardCompletion[]
    aims: DashboardAim[]
    /** When the student joined each class. */
    joined?: { group_id: string; joined_at: string }[]
  },
  nowMs = Date.now(),
): { classes: ClassSummary[]; urgent: UrgentItem[] } {
  const attemptByTest = new Map<string, DashboardAttempt>()
  for (const a of input.attempts) {
    const prev = attemptByTest.get(a.test_id)
    if (!prev || (!isAttemptSubmitted(prev) && isAttemptSubmitted(a))) {
      attemptByTest.set(a.test_id, a)
    }
  }
  const completedMaterials = new Set(input.completions.map(c => `${c.group_id}:${c.material_id}`))
  const groupNameById = new Map(input.groups.map(g => [g.id, g.name]))
  const joinedMs = new Map((input.joined ?? []).map(j => [j.group_id, Date.parse(j.joined_at)]))
  const urgent: UrgentItem[] = []

  const classes: ClassSummary[] = input.groups.map(group => {
    const groupTests = input.tests.filter(t => t.group_id === group.id)
    const groupMaterials = input.materials.filter(m => m.group_id === group.id)
    const groupAims = input.aims.filter(a => a.group_id === group.id)

    let overdueCount = 0
    let dueSoonCount = 0
    let unsubmittedCount = 0
    let newItemsCount = 0
    let nextDeadline: ClassSummary["nextDeadline"] = null

    const trackDeadline = (title: string, dueAt: string, dueMs: number) => {
      if (!Number.isFinite(dueMs) || dueMs < nowMs) return
      if (!nextDeadline || dueMs < nextDeadline.dueMs) {
        nextDeadline = { title, dueAt, dueMs }
      }
    }

    for (const test of groupTests) {
      const submitted = isAttemptSubmitted(attemptByTest.get(test.id))
      if (submitted) continue
      // Due before the student joined: not late, as in lateSubmissions on the teacher's side.
      if (test.due_date && Date.parse(test.due_date) < (joinedMs.get(group.id) ?? -Infinity)) continue
      unsubmittedCount += 1

      const createdMs = Date.parse(test.created_at)
      if (Number.isFinite(createdMs) && nowMs - createdMs >= 0 && nowMs - createdMs <= NEW_WINDOW_MS) {
        newItemsCount += 1
      }

      if (test.due_date) {
        const dueMs = Date.parse(test.due_date)
        if (Number.isFinite(dueMs)) {
          if (dueMs < nowMs) {
            overdueCount += 1
            urgent.push({
              kind: "overdue",
              testId: test.id,
              testTitle: test.title,
              groupId: group.id,
              groupName: groupNameById.get(group.id) ?? group.name,
              dueAt: test.due_date,
              dueMs,
            })
          } else {
            trackDeadline(test.title, test.due_date, dueMs)
            if (dueMs - nowMs <= DUE_SOON_MS) {
              dueSoonCount += 1
              urgent.push({
                kind: "due_soon",
                testId: test.id,
                testTitle: test.title,
                groupId: group.id,
                groupName: groupNameById.get(group.id) ?? group.name,
                dueAt: test.due_date,
                dueMs,
              })
            }
          }
        }
      }
    }

    for (const mat of groupMaterials) {
      if (completedMaterials.has(`${group.id}:${mat.id}`)) continue
      const releasedIso = mat.release_at ?? mat.created_at
      const releasedMs = Date.parse(releasedIso)
      if (Number.isFinite(releasedMs) && nowMs - releasedMs >= 0 && nowMs - releasedMs <= NEW_WINDOW_MS) {
        newItemsCount += 1
      }
    }

    for (const aim of groupAims) {
      if (!aim.end_date) continue
      const endIso = aim.end_date.includes("T") ? aim.end_date : `${aim.end_date}T23:59:59+07:00`
      const endMs = Date.parse(endIso)
      if (!Number.isFinite(endMs) || endMs < nowMs) continue
      trackDeadline(aim.title, endIso, endMs)
      if (endMs - nowMs <= DUE_SOON_MS) {
        dueSoonCount += 1
      }
    }

    return { group, overdueCount, dueSoonCount, unsubmittedCount, newItemsCount, nextDeadline }
  })

  classes.sort((a, b) =>
    (b.overdueCount - a.overdueCount) ||
    (b.dueSoonCount - a.dueSoonCount) ||
    (b.unsubmittedCount - a.unsubmittedCount) ||
    (b.newItemsCount - a.newItemsCount) ||
    ((a.nextDeadline?.dueMs ?? Number.POSITIVE_INFINITY) - (b.nextDeadline?.dueMs ?? Number.POSITIVE_INFINITY)),
  )

  urgent.sort((a, b) => {
    // Overdue tests can no longer be opened: they must not push out what still can be done.
    if (a.kind !== b.kind) return a.kind === "due_soon" ? -1 : 1
    return a.kind === "due_soon" ? a.dueMs - b.dueMs : b.dueMs - a.dueMs
  })

  return { classes, urgent: urgent.slice(0, 5) }
}
