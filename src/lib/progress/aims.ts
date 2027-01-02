import type { AimCadence, PracticeMode, Row } from '@/types/database'

const VN_OFFSET_MS = 7 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const AT_RISK_LAG_POINTS = 25

export type AimMetric = 'tests' | 'listening' | 'writing' | 'speaking_mins'

export type AimStatus = 'done' | 'on_track' | 'at_risk' | 'late'

export type AimTarget = Pick<
  Row<'aims'>,
  | 'start_date'
  | 'end_date'
  | 'target_tests'
  | 'target_min_score'
  | 'target_listening'
  | 'target_writing'
  | 'target_speaking_mins'
> & {
  group_id?: string
  /** Missing means 'once'. */
  cadence?: AimCadence
}

/** One period of an aim, as VN calendar dates (YYYY-MM-DD, inclusive). */
export type AimPeriod = { index: number; start_date: string; end_date: string }

export type AimPeriodSummary = {
  period: AimPeriod
  periods_done: number
  periods_elapsed: number
  periods_total: number
  streak: number
  /** Finished periods missed in a row up to now; 0 as soon as the running one is met. */
  missed: number
}

export type AimAttemptInput = Pick<
  Row<'test_attempts'>,
  'status' | 'auto_score' | 'teacher_score'
> & {
  submitted_at: string | Date | number
  group_id?: string
}

export type AimPracticeInput = {
  mode: PracticeMode | string
  duration_seconds: number
  created_at: string | Date | number
  group_id?: string
}

export type AimEventInput = {
  event_type: Row<'activity_events'>['event_type'] | string
  numeric_value?: number | null
  created_at: string | Date | number
  group_id?: string
}

export type AimInputs = {
  attempts?: readonly AimAttemptInput[]
  practiceSessions?: readonly AimPracticeInput[]
  events?: readonly AimEventInput[]
}

export type AimProgressPart = {
  metric: AimMetric
  value: number
  target: number
  pct: number
}

export type AimProgressResult = {
  pct: number
  parts: AimProgressPart[]
  status: AimStatus
  periods: AimPeriodSummary
}

export type TimeInput = Date | string | number

function toEpochMs(value: TimeInput): number {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number') return value
  return Date.parse(value)
}

/** Parses YYYY-MM-DD as 00:00:00.000 in Asia/Ho_Chi_Minh (fixed UTC+07:00). */
function parseVnDateStartMs(dateStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) return Number.NaN
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  return Date.UTC(year, month - 1, day) - VN_OFFSET_MS
}

// Calendar-day arithmetic on VN dates: a day number is days since 1970-01-01.
function dayNumber(dateStr: string): number {
  return Math.round((parseVnDateStartMs(dateStr) + VN_OFFSET_MS) / DAY_MS)
}
function dayString(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}
function vnToday(now: TimeInput): number {
  return Math.floor((toEpochMs(now) + VN_OFFSET_MS) / DAY_MS)
}

/** All periods of the aim in order; mirrors learning_private.aim_periods (weeks run Monday–Sunday). */
export function aimPeriods(aim: Pick<AimTarget, 'start_date' | 'end_date' | 'cadence'>): AimPeriod[] {
  const start = dayNumber(aim.start_date)
  const end = dayNumber(aim.end_date)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return []
  const spans: Array<[number, number]> = []
  if (aim.cadence === 'daily') {
    for (let day = start; day <= end; day++) spans.push([day, day])
  } else if (aim.cadence === 'weekly') {
    const isoDow = ((new Date(start * DAY_MS).getUTCDay() + 6) % 7) + 1
    for (let monday = start - (isoDow - 1); monday <= end; monday += 7) {
      spans.push([Math.max(monday, start), Math.min(monday + 6, end)])
    }
  } else {
    spans.push([start, end])
  }
  return spans.map(([from, to], index) => ({ index, start_date: dayString(from), end_date: dayString(to) }))
}

/** Before the aim: first period. After it: last period. Otherwise the period holding today (VN). */
export function currentAimPeriod(aim: Pick<AimTarget, 'start_date' | 'end_date' | 'cadence'>, now: TimeInput): AimPeriod {
  const periods = aimPeriods(aim)
  const day = Math.max(vnToday(now), dayNumber(aim.start_date))
  return periods.filter(p => dayNumber(p.start_date) <= day).at(-1) ?? periods[0]
}

/** Matches CHECK aims_cadence_span: daily spans ≤ 365 days apart, weekly ≤ 370. */
export function isValidAimSpan(cadence: AimCadence, start_date: string, end_date: string): boolean {
  const span = dayNumber(end_date) - dayNumber(start_date)
  if (!Number.isFinite(span) || span < 0) return false
  return cadence === 'once' || span <= (cadence === 'daily' ? 365 : 370)
}

function getAimWindowMs(aim: Pick<AimTarget, 'start_date' | 'end_date'>): {
  startsAtMs: number
  endsBeforeMs: number
} {
  const startsAtMs = parseVnDateStartMs(aim.start_date)
  const endDayStartMs = parseVnDateStartMs(aim.end_date)
  return {
    startsAtMs,
    endsBeforeMs: endDayStartMs + DAY_MS,
  }
}

function sameGroup(aimGroupId: string | undefined, itemGroupId: string | undefined): boolean {
  return aimGroupId === undefined || itemGroupId === undefined || aimGroupId === itemGroupId
}

function inWindow(tsMs: number, startsAtMs: number, endsBeforeMs: number): boolean {
  return Number.isFinite(tsMs) && tsMs >= startsAtMs && tsMs < endsBeforeMs
}

function countMetrics(
  aim: AimTarget,
  inputs: AimInputs,
  startsAtMs: number,
  endsBeforeMs: number,
): Record<AimMetric, number> {
  let tests = 0
  for (const attempt of inputs.attempts ?? []) {
    if (attempt.status !== 'graded') continue
    if (!sameGroup(aim.group_id, attempt.group_id)) continue
    const submittedMs = toEpochMs(attempt.submitted_at)
    if (!inWindow(submittedMs, startsAtMs, endsBeforeMs)) continue
    const effectiveScore = attempt.teacher_score ?? attempt.auto_score
    if (effectiveScore >= aim.target_min_score) {
      tests += 1
    }
  }

  let listening = 0
  let writing = 0
  let speakingSeconds = 0

  if (inputs.practiceSessions !== undefined) {
    for (const session of inputs.practiceSessions) {
      if (!sameGroup(aim.group_id, session.group_id)) continue
      const createdMs = toEpochMs(session.created_at)
      if (!inWindow(createdMs, startsAtMs, endsBeforeMs)) continue
      if (session.mode === 'listening') {
        listening += 1
      } else if (session.mode === 'writing') {
        writing += 1
      } else if (session.mode === 'speaking') {
        const seconds = Number.isFinite(session.duration_seconds) ? Math.max(0, session.duration_seconds) : 0
        speakingSeconds += seconds
      }
    }
    return {
      tests,
      listening,
      writing,
      speaking_mins: speakingSeconds / 60,
    }
  }

  let speakingMins = 0
  for (const event of inputs.events ?? []) {
    if (!sameGroup(aim.group_id, event.group_id)) continue
    const createdMs = toEpochMs(event.created_at)
    if (!inWindow(createdMs, startsAtMs, endsBeforeMs)) continue
    const val =
      event.numeric_value !== null && event.numeric_value !== undefined && Number.isFinite(event.numeric_value)
        ? Math.max(0, event.numeric_value)
        : 1
    if (event.event_type === 'listening_done') {
      listening += val
    } else if (event.event_type === 'writing_done') {
      writing += val
    } else if (event.event_type === 'speaking_done') {
      const mins =
        event.numeric_value !== null && event.numeric_value !== undefined && Number.isFinite(event.numeric_value)
          ? Math.max(0, event.numeric_value)
          : 0
      speakingMins += mins
    }
  }

  return {
    tests,
    listening,
    writing,
    speaking_mins: speakingMins,
  }
}

function resolveStatus(
  pct: number,
  nowMs: number,
  startsAtMs: number,
  endsBeforeMs: number,
): AimStatus {
  if (pct >= 100) return 'done'
  if (nowMs >= endsBeforeMs) return 'late'
  if (nowMs <= startsAtMs || endsBeforeMs <= startsAtMs) return 'on_track'
  const timeElapsedPct = ((nowMs - startsAtMs) / (endsBeforeMs - startsAtMs)) * 100
  if (timeElapsedPct - pct > AT_RISK_LAG_POINTS) return 'at_risk'
  return 'on_track'
}

/**
 * Returns the whole number of Vietnam-calendar days remaining in the aim window
 * (0 once past `end_date` in Asia/Ho_Chi_Minh).
 */
export function daysLeft(aim: Pick<AimTarget, 'start_date' | 'end_date'>, now: TimeInput): number {
  const { endsBeforeMs } = getAimWindowMs(aim)
  const nowMs = toEpochMs(now)
  if (!Number.isFinite(endsBeforeMs) || !Number.isFinite(nowMs)) return 0
  const remaining = Math.ceil((endsBeforeMs - nowMs) / DAY_MS)
  return remaining > 0 ? remaining : 0
}

function windowProgress(aim: AimTarget, inputs: AimInputs, startsAtMs: number, endsBeforeMs: number) {
  const totals = countMetrics(aim, inputs, startsAtMs, endsBeforeMs)
  const candidates: ReadonlyArray<{ metric: AimMetric; value: number; target: number }> = [
    { metric: 'tests', value: totals.tests, target: aim.target_tests },
    { metric: 'listening', value: totals.listening, target: aim.target_listening },
    { metric: 'writing', value: totals.writing, target: aim.target_writing },
    { metric: 'speaking_mins', value: totals.speaking_mins, target: aim.target_speaking_mins },
  ]

  const parts: AimProgressPart[] = []
  for (const item of candidates) {
    if (!Number.isFinite(item.target) || item.target <= 0) continue
    const contribution = Math.min(1, Math.max(0, item.value) / item.target)
    parts.push({
      metric: item.metric,
      value: item.value,
      target: item.target,
      pct: contribution * 100,
    })
  }

  const pct = parts.length === 0 ? 0 : parts.reduce((sum, part) => sum + part.pct, 0) / parts.length
  return { pct, parts }
}

/**
 * Mirrors `learning_private.calculate_aim_progress` / `group_aim_progress` in TypeScript: pct, parts and
 * status cover the current period (the whole aim for 'once'); `periods` is the period history and streak.
 * Adds deterministic pacing status (`done` | `on_track` | `at_risk` | `late`).
 */
export function computeAimProgress(
  aim: AimTarget,
  inputs: AimInputs,
  now: TimeInput,
): AimProgressResult {
  const nowMs = toEpochMs(now)
  const today = vnToday(now)
  const all = aimPeriods(aim)
  const current = currentAimPeriod(aim, now) ?? { index: 0, start_date: aim.start_date, end_date: aim.end_date }
  const window = getAimWindowMs(current)
  const { pct, parts } = windowProgress(aim, inputs, window.startsAtMs, window.endsBeforeMs)
  const paced = resolveStatus(pct, nowMs, window.startsAtMs, window.endsBeforeMs)
  // A single day is not behind schedule at 6 in the morning.
  const status = aim.cadence === 'daily' && paced === 'at_risk' ? 'on_track' : paced

  const elapsed = all.filter(p => dayNumber(p.start_date) <= today)
  const met = elapsed.map(p => {
    if (p.index === current.index) return pct >= 100
    const w = getAimWindowMs(p)
    return windowProgress(aim, inputs, w.startsAtMs, w.endsBeforeMs).pct >= 100
  })
  // A running period that is not met yet does not break the streak.
  const startIndex = pct >= 100 || today > dayNumber(aim.end_date) ? current.index : current.index - 1
  const lastMiss = elapsed.reduce((miss, p, i) => (!met[i] && p.index <= startIndex ? Math.max(miss, p.index) : miss), -1)

  return {
    pct,
    parts,
    status,
    periods: {
      period: current,
      periods_done: met.filter(Boolean).length,
      periods_elapsed: elapsed.length,
      periods_total: all.length,
      streak: Math.max(0, startIndex - lastMiss),
      missed: Math.max(0, startIndex - met.lastIndexOf(true)),
    },
  }
}
