import { computeAimProgress, type AimStatus, type AimTarget } from './aims'
import type { Skill } from './mastery'
import type { PracticeMode } from '@/types/database'

const DAY_MS = 24 * 60 * 60 * 1000
const VN_OFFSET_MS = 7 * 60 * 60 * 1000

/** The VN week (Monday–Sunday) holding `date` (YYYY-MM-DD); null if the date is not a real calendar day. */
export function weekOf(date: string) {
  const ms = Date.parse(`${date}T00:00:00Z`)
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== date) return null
  const monday = ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS
  const day = (offset: number) => new Date(monday + offset * DAY_MS).toISOString().slice(0, 10)
  return { start: day(0), end: day(6), fromMs: monday - VN_OFFSET_MS, toMs: monday + 7 * DAY_MS - VN_OFFSET_MS }
}

export type WeeklyReportInput = {
  /** Any VN calendar day of the week (YYYY-MM-DD). */
  week: string
  now: Date | string | number
  members: { student_id: string; joined_at: string }[]
  aims: (AimTarget & { id: string })[]
  /** Attempts on the group's tests, from the earliest aim start (aims need their whole window). */
  attempts: { student_id: string; status: 'submitted' | 'graded'; auto_score: number; teacher_score: number | null; submitted_at: string }[]
  practice: { student_id: string; mode: PracticeMode; duration_seconds: number; created_at: string }[]
  escalations: { created_at: string; answered_at: string | null }[]
  events: { student_id: string; created_at: string }[]
  mastery: { student_id: string; skill: Skill; mastery_prob: number }[]
}

/** Every number here is computed by code (rule 6); the LLM commentary may only repeat them. */
export type WeeklyFacts = {
  week_start: string
  week_end: string
  students: number
  active_students: number
  inactive_students: number
  aims: number
  /** One count per (aim, student) pair, evaluated at the end of the week (or now for the running week). */
  aim_status: Record<AimStatus, number>
  tests_graded: number
  avg_test_score: number | null
  practice: Record<PracticeMode, number>
  escalations_opened: number
  escalations_answered: number
  /** Lowest class-average mastery (snapshot at request time, not per week). */
  weakest_skill: Skill | null
}

const vnDay = (ms: number) => new Date(ms + VN_OFFSET_MS).toISOString().slice(0, 10)

/** A daily aim over the days of the week so far: done when every day is met; today may still be open. */
function dailyStatus(aim: AimTarget, work: Parameters<typeof computeAimProgress>[1], from: string, asOfDay: string, weekOver: boolean): AimStatus {
  const missed: string[] = []
  const to = aim.end_date < asOfDay ? aim.end_date : asOfDay
  let days = 0
  for (let ms = Date.parse(`${from}T00:00:00Z`); ms <= Date.parse(`${to}T00:00:00Z`); ms += DAY_MS) {
    const day = new Date(ms).toISOString().slice(0, 10)
    days += 1
    if (computeAimProgress({ ...aim, cadence: 'once', start_date: day, end_date: day }, work, `${day}T12:00:00+07:00`).pct < 100) missed.push(day)
  }
  if (days > 0 && missed.length === 0) return 'done'
  if (weekOver) return 'late'
  return missed.some((day) => day < asOfDay) ? 'at_risk' : 'on_track'
}

export function weeklyReport(input: WeeklyReportInput): { facts: WeeklyFacts; inactiveStudentIds: string[] } {
  const week = weekOf(input.week)
  if (!week) throw new Error('invalid week')
  const inWeek = (ts: string | null) => ts !== null && Date.parse(ts) >= week.fromMs && Date.parse(ts) < week.toMs
  const asOf = Math.min(new Date(input.now).getTime(), week.toMs - 1)

  const students = input.members.filter((m) => Date.parse(m.joined_at) < week.toMs).map((m) => m.student_id)
  const joined = new Map(input.members.map((m) => [m.student_id, vnDay(Date.parse(m.joined_at))]))
  const enrolled = new Set(students)
  const active = new Set(
    [
      ...input.events.filter((e) => inWeek(e.created_at)),
      ...input.practice.filter((p) => inWeek(p.created_at)),
      ...input.attempts.filter((a) => inWeek(a.submitted_at)),
    ]
      .map((row) => row.student_id)
      .filter((id) => enrolled.has(id)),
  )

  const aims = input.aims.filter((aim) => aim.start_date <= week.end && aim.end_date >= week.start)
  const aimStatus: Record<AimStatus, number> = { done: 0, on_track: 0, at_risk: 0, late: 0 }
  for (const aim of aims) {
    for (const id of students) {
      const joinedDay = joined.get(id)!
      if (aim.end_date < joinedDay) continue
      const work = {
        attempts: input.attempts.filter((a) => a.student_id === id),
        practiceSessions: input.practice.filter((p) => p.student_id === id),
      }
      if (aim.cadence === 'daily') {
        aimStatus[dailyStatus(aim, work, [week.start, aim.start_date, joinedDay].sort()[2], vnDay(asOf), new Date(input.now).getTime() >= week.toMs)] += 1
        continue
      }
      const result = computeAimProgress(aim, work, asOf)
      // asOf is the last moment of the week, when an aim ending that Sunday is not over yet: it is by the time of the report.
      const missed = result.status !== 'done' && result.periods.period.end_date === week.end && new Date(input.now).getTime() >= week.toMs
      aimStatus[missed ? 'late' : result.status] += 1
    }
  }

  const scores = input.attempts
    .filter((a) => a.status === 'graded' && enrolled.has(a.student_id) && inWeek(a.submitted_at))
    .map((a) => Number(a.teacher_score ?? a.auto_score))
  const practice: Record<PracticeMode, number> = { listening: 0, speaking: 0, writing: 0, image: 0, reading: 0 }
  for (const p of input.practice) if (enrolled.has(p.student_id) && inWeek(p.created_at)) practice[p.mode] += 1

  const bySkill = new Map<Skill, number[]>()
  for (const row of input.mastery) if (enrolled.has(row.student_id)) bySkill.set(row.skill, [...(bySkill.get(row.skill) ?? []), Number(row.mastery_prob)])
  const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length
  const weakest = [...bySkill].sort((a, b) => average(a[1]) - average(b[1]))[0]

  return {
    facts: {
      week_start: week.start,
      week_end: week.end,
      students: students.length,
      active_students: active.size,
      inactive_students: students.length - active.size,
      aims: aims.length,
      aim_status: aimStatus,
      tests_graded: scores.length,
      avg_test_score: scores.length ? Math.round(average(scores) * 10) / 10 : null,
      practice,
      escalations_opened: input.escalations.filter((e) => inWeek(e.created_at)).length,
      escalations_answered: input.escalations.filter((e) => inWeek(e.answered_at)).length,
      weakest_skill: weakest?.[0] ?? null,
    },
    inactiveStudentIds: students.filter((id) => !active.has(id)),
  }
}
