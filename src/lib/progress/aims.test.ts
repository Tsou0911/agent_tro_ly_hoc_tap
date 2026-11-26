import { describe, expect, it } from 'vitest'
import { computeAimProgress, daysLeft, type AimTarget } from './aims'

function makeAim(overrides: Partial<AimTarget> = {}): AimTarget {
  return {
    group_id: 'group-1',
    start_date: '2026-11-01',
    end_date: '2026-11-10',
    target_tests: 0,
    target_min_score: 0,
    target_listening: 0,
    target_writing: 0,
    target_speaking_mins: 0,
    ...overrides,
  }
}

describe('computeAimProgress', () => {
  it('returns 0 pct and on_track for empty inputs inside window', () => {
    const aim = makeAim({ target_tests: 1, target_min_score: 70, target_listening: 2 })
    const result = computeAimProgress(aim, {}, '2026-11-01T10:00:00+07:00')

    expect(result.pct).toBe(0)
    expect(result.status).toBe('on_track')
    expect(result.parts).toEqual([
      { metric: 'tests', value: 0, target: 1, pct: 0 },
      { metric: 'listening', value: 0, target: 2, pct: 0 },
    ])
  })

  it('caps each metric contribution at 100% while preserving actual value in parts', () => {
    // Mirrors SCHEMA_V2_NOTES.md aim_progress scenario:
    // target: 1 test >= 70, 2 listening; 80-pt test + 1 listening => 75%
    // extra tests keep test contribution capped at 100%.
    const aim = makeAim({ target_tests: 1, target_min_score: 70, target_listening: 2 })
    const result = computeAimProgress(
      aim,
      {
        attempts: [
          { status: 'graded', auto_score: 80, teacher_score: null, submitted_at: '2026-11-02T12:00:00+07:00' },
          { status: 'graded', auto_score: 95, teacher_score: null, submitted_at: '2026-11-03T12:00:00+07:00' },
        ],
        practiceSessions: [
          { mode: 'listening', duration_seconds: 120, created_at: '2026-11-02T14:00:00+07:00' },
        ],
      },
      '2026-11-03T15:00:00+07:00',
    )

    expect(result.pct).toBe(75)
    expect(result.parts).toEqual([
      { metric: 'tests', value: 2, target: 1, pct: 100 },
      { metric: 'listening', value: 1, target: 2, pct: 50 },
    ])
    expect(result.status).toBe('on_track')
  })

  it('uses teacher_score over auto_score when present (including 0) and ignores pending essays', () => {
    const aim = makeAim({ target_tests: 2, target_min_score: 70 })
    const result = computeAimProgress(
      aim,
      {
        attempts: [
          // Pending essay: auto_score >= 70, but status is 'submitted' -> ignored
          { status: 'submitted', auto_score: 90, teacher_score: null, submitted_at: '2026-11-02T10:00:00+07:00' },
          // Teacher overrides low auto_score to passing -> counts
          { status: 'graded', auto_score: 45, teacher_score: 70, submitted_at: '2026-11-03T10:00:00+07:00' },
          // Teacher overrides high auto_score to 0 -> fails threshold (tests coalescing 0 properly)
          { status: 'graded', auto_score: 95, teacher_score: 0, submitted_at: '2026-11-04T10:00:00+07:00' },
          // Graded below threshold -> ignored
          { status: 'graded', auto_score: 69.99, teacher_score: null, submitted_at: '2026-11-05T10:00:00+07:00' },
        ],
      },
      '2026-11-05T12:00:00+07:00',
    )

    expect(result.parts).toEqual([{ metric: 'tests', value: 1, target: 2, pct: 50 }])
    expect(result.pct).toBe(50)
  })

  it('aggregates listening, writing, speaking_mins (seconds/60) and ignores image mode', () => {
    const aim = makeAim({
      target_listening: 2,
      target_writing: 2,
      target_speaking_mins: 5,
    })
    const result = computeAimProgress(
      aim,
      {
        practiceSessions: [
          { mode: 'listening', duration_seconds: 60, created_at: '2026-11-01T09:00:00+07:00' },
          { mode: 'writing', duration_seconds: 300, created_at: '2026-11-01T10:00:00+07:00' },
          { mode: 'speaking', duration_seconds: 90, created_at: '2026-11-01T11:00:00+07:00' },
          { mode: 'speaking', duration_seconds: 60, created_at: '2026-11-01T12:00:00+07:00' },
          { mode: 'image', duration_seconds: 999, created_at: '2026-11-01T13:00:00+07:00' },
        ],
      },
      '2026-11-01T15:00:00+07:00',
    )

    // listening: 1/2 (50%), writing: 1/2 (50%), speaking_mins: 150/60 = 2.5 / 5 (50%)
    expect(result.parts).toEqual([
      { metric: 'listening', value: 1, target: 2, pct: 50 },
      { metric: 'writing', value: 1, target: 2, pct: 50 },
      { metric: 'speaking_mins', value: 2.5, target: 5, pct: 50 },
    ])
    expect(result.pct).toBe(50)
  })

  it('enforces inclusive Asia/Ho_Chi_Minh date window boundaries in UTC', () => {
    // 2026-11-01 00:00:00+07:00 === 2026-10-31T17:00:00.000Z
    // 2026-11-11 00:00:00+07:00 === 2026-11-10T17:00:00.000Z (exclusive end)
    const aim = makeAim({ target_tests: 10, target_min_score: 50, target_listening: 10 })

    const result = computeAimProgress(
      aim,
      {
        attempts: [
          // 1ms before VN start -> excluded
          { status: 'graded', auto_score: 100, teacher_score: null, submitted_at: '2026-10-31T16:59:59.999Z' },
          // Exact VN start -> included
          { status: 'graded', auto_score: 100, teacher_score: null, submitted_at: '2026-10-31T17:00:00.000Z' },
          // 1ms before VN end -> included
          { status: 'graded', auto_score: 100, teacher_score: null, submitted_at: '2026-11-10T16:59:59.999Z' },
          // Exact VN exclusive end -> excluded
          { status: 'graded', auto_score: 100, teacher_score: null, submitted_at: '2026-11-10T17:00:00.000Z' },
        ],
        practiceSessions: [
          { mode: 'listening', duration_seconds: 10, created_at: '2026-10-31T16:59:59.999Z' },
          { mode: 'listening', duration_seconds: 10, created_at: '2026-10-31T17:00:00.000Z' },
          { mode: 'listening', duration_seconds: 10, created_at: '2026-11-10T16:59:59.999Z' },
          { mode: 'listening', duration_seconds: 10, created_at: '2026-11-10T17:00:00.000Z' },
        ],
      },
      '2026-11-10T16:59:59.000Z',
    )

    expect(result.parts).toEqual([
      { metric: 'tests', value: 2, target: 10, pct: 20 },
      { metric: 'listening', value: 2, target: 10, pct: 20 },
    ])
  })

  it('transitions cleanly across on_track, at_risk, late, and done', () => {
    const aim = makeAim({ start_date: '2026-11-01', end_date: '2026-11-10', target_listening: 4 })
    const oneDone = {
      practiceSessions: [{ mode: 'listening', duration_seconds: 60, created_at: '2026-11-01T10:00:00+07:00' }],
    } // pct = 25%
    const fourDone = {
      practiceSessions: [
        { mode: 'listening', duration_seconds: 60, created_at: '2026-11-01T10:00:00+07:00' },
        { mode: 'listening', duration_seconds: 60, created_at: '2026-11-02T10:00:00+07:00' },
        { mode: 'listening', duration_seconds: 60, created_at: '2026-11-03T10:00:00+07:00' },
        { mode: 'listening', duration_seconds: 60, created_at: '2026-11-04T10:00:00+07:00' },
      ],
    } // pct = 100%

    // Before start -> on_track
    expect(computeAimProgress(aim, {}, '2026-10-31T12:00:00+07:00').status).toBe('on_track')

    // Exactly 50% elapsed (5 days of 10), pct = 25% -> lag = 25 (not > 25) -> on_track
    expect(computeAimProgress(aim, oneDone, '2026-11-06T00:00:00+07:00').status).toBe('on_track')

    // > 50% elapsed, pct = 25% -> lag > 25 -> at_risk
    expect(computeAimProgress(aim, oneDone, '2026-11-06T00:00:01+07:00').status).toBe('at_risk')

    // Still on end_date (23:59:59+07:00) -> not past end date yet -> at_risk
    expect(computeAimProgress(aim, oneDone, '2026-11-10T23:59:59+07:00').status).toBe('at_risk')

    // At 00:00:00+07:00 next day (past end date) and pct < 100 -> late
    expect(computeAimProgress(aim, oneDone, '2026-11-11T00:00:00+07:00').status).toBe('late')

    // Past end date but pct >= 100 -> done takes precedence over late
    expect(computeAimProgress(aim, fourDone, '2026-11-12T00:00:00+07:00').status).toBe('done')
  })

  it('ignores zero and negative targets', () => {
    const aim = makeAim({
      target_tests: 0,
      target_listening: -2,
      target_writing: 2,
      target_speaking_mins: -5,
    })

    const result = computeAimProgress(
      aim,
      {
        attempts: [
          { status: 'graded', auto_score: 100, teacher_score: null, submitted_at: '2026-11-02T10:00:00+07:00' },
        ],
        practiceSessions: [
          { mode: 'listening', duration_seconds: 60, created_at: '2026-11-02T10:00:00+07:00' },
          { mode: 'writing', duration_seconds: 60, created_at: '2026-11-02T10:00:00+07:00' },
          { mode: 'speaking', duration_seconds: 600, created_at: '2026-11-02T10:00:00+07:00' },
        ],
      },
      '2026-11-02T12:00:00+07:00',
    )

    expect(result.parts).toEqual([{ metric: 'writing', value: 1, target: 2, pct: 50 }])
    expect(result.pct).toBe(50)

    const noPositiveTargets = makeAim({
      target_tests: 0,
      target_listening: -1,
      target_writing: 0,
      target_speaking_mins: 0,
    })
    const emptyRes = computeAimProgress(noPositiveTargets, {}, '2026-11-02T12:00:00+07:00')
    expect(emptyRes.parts).toEqual([])
    expect(emptyRes.pct).toBe(0)
  })

  it('filters mismatched group_id when group_id is provided on inputs and supports activity_events fallback', () => {
    const aim = makeAim({ group_id: 'group-1', target_listening: 2, target_speaking_mins: 4 })
    const result = computeAimProgress(
      aim,
      {
        events: [
          { group_id: 'group-1', event_type: 'listening_done', numeric_value: 1, created_at: '2026-11-02T10:00:00+07:00' },
          { group_id: 'group-2', event_type: 'listening_done', numeric_value: 1, created_at: '2026-11-02T10:00:00+07:00' },
          { group_id: 'group-1', event_type: 'speaking_done', numeric_value: 2, created_at: '2026-11-02T11:00:00+07:00' },
          { group_id: 'group-1', event_type: 'doc_question', numeric_value: 1, created_at: '2026-11-02T11:00:00+07:00' },
        ],
      },
      '2026-11-02T12:00:00+07:00',
    )

    expect(result.parts).toEqual([
      { metric: 'listening', value: 1, target: 2, pct: 50 },
      { metric: 'speaking_mins', value: 2, target: 4, pct: 50 },
    ])
    expect(result.pct).toBe(50)
  })
})

describe('daysLeft', () => {
  it('computes days remaining in Asia/Ho_Chi_Minh and clamps to 0 once past end_date', () => {
    const aim = makeAim({ start_date: '2026-11-01', end_date: '2026-11-10' })

    // On Nov 1 (any time in VN) -> 10 days including Nov 1..Nov 10
    expect(daysLeft(aim, '2026-10-31T17:00:00.000Z')).toBe(10)
    expect(daysLeft(aim, '2026-11-01T23:59:59+07:00')).toBe(10)

    // On Nov 10 (end_date in VN) -> 1 day left until Nov 11 00:00+07:00
    expect(daysLeft(aim, '2026-11-10T00:00:00+07:00')).toBe(1)
    expect(daysLeft(aim, '2026-11-10T16:59:59.999Z')).toBe(1)

    // At Nov 11 00:00:00+07:00 (17:00Z on Nov 10) and later -> 0
    expect(daysLeft(aim, '2026-11-10T17:00:00.000Z')).toBe(0)
    expect(daysLeft(aim, '2026-11-15T12:00:00+07:00')).toBe(0)
  })
})
