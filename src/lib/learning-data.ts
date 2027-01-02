import "server-only"
import { createClient } from "@/lib/supabase/server"
import { vi } from "@/lib/i18n/vi"

export async function classContext(query?: string) {
  const db = await createClient()
  const { data, error } = await db.from("groups").select("id,name,language,join_code,created_at").order("created_at", { ascending: false })
  if (error) throw new Error(vi.groups.errors.groupsUnavailable)
  const groups = data ?? []
  return { db, groups, group: groups.find(g => g.id === query) ?? groups[0] }
}

export function mondayInVietnam() {
  const now = new Date(Date.now() + 7 * 3600_000)
  now.setUTCDate(now.getUTCDate() - (now.getUTCDay() + 6) % 7)
  return now.toISOString().slice(0, 10)
}

type Db = Awaited<ReturnType<typeof createClient>>

/** The student's running aims that are not finished yet, for the deadline cards. */
export async function openAims(db: Db, groupIds: string[], studentId: string) {
  if (!groupIds.length) return { data: [], error: null }
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
  const aims = await db.from("aims").select("id,group_id,title,end_date").in("group_id", groupIds).gte("end_date", today)
  if (aims.error) return aims
  const progress = await Promise.all([...new Set(aims.data.map(a => a.group_id))].map(id => db.rpc("group_aim_progress", { p_group_id: id })))
  const failed = progress.find(p => p.error)
  if (failed) return { data: null, error: failed.error }
  // A repeating aim is finished only when its last period is.
  const done = new Set(progress.flatMap(p => p.data ?? [])
    .filter(p => p.student_id === studentId && Number(p.percent) >= 100 && p.periods_elapsed >= p.periods_total).map(p => p.aim_id))
  return { data: aims.data.filter(a => !done.has(a.id)), error: null }
}
