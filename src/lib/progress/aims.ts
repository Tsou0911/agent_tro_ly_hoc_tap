import type { PracticeMode, Row } from '@/types/database'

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

/**
 * Mirrors `learning_private.calculate_aim_progress` in TypeScript and adds
 * deterministic pacing status (`done` | `on_track` | `at_risk` | `late`).
 */
export function computeAimProgress(
  aim: AimTarget,
  inputs: AimInputs,
  now: TimeInput,
): AimProgressResult {
  const { startsAtMs, endsBeforeMs } = getAimWindowMs(aim)
  const nowMs = toEpochMs(now)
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
  const status = resolveStatus(pct, nowMs, startsAtMs, endsBeforeMs)

  return { pct, parts, status }
}
