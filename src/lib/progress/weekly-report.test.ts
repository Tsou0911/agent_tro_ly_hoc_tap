import { describe, expect, it } from 'vitest'
import { weekOf, weeklyReport, type WeeklyReportInput } from './weekly-report'

// Week of Mon 14/12/2026 – Sun 20/12/2026 (VN). VN midnight Monday = 2026-12-13T17:00Z.
const aim = {
  id: 'aim-1', cadence: 'weekly' as const, start_date: '2026-12-01', end_date: '2026-12-31',
  target_tests: 0, target_min_score: 0, target_listening: 2, target_writing: 0, target_speaking_mins: 0,
}
const base: WeeklyReportInput = {
  week: '2026-12-16',
  now: '2026-12-25T00:00:00Z',
  members: [
    { student_id: 'a', joined_at: '2026-12-01T00:00:00Z' },
    { student_id: 'b', joined_at: '2026-12-01T00:00:00Z' },
    { student_id: 'c', joined_at: '2026-12-01T00:00:00Z' },
    { student_id: 'later', joined_at: '2026-12-22T00:00:00Z' },
  ],
  aims: [aim, { ...aim, id: 'old', cadence: 'once', start_date: '2026-11-01', end_date: '2026-11-30' }],
  attempts: [
    { student_id: 'a', status: 'graded', auto_score: 80, teacher_score: null, submitted_at: '2026-12-15T03:00:00Z' },
    { student_id: 'b', status: 'graded', auto_score: 40, teacher_score: 65, submitted_at: '2026-12-16T03:00:00Z' },
    { student_id: 'b', status: 'submitted', auto_score: 10, teacher_score: null, submitted_at: '2026-12-16T04:00:00Z' },
    { student_id: 'a', status: 'graded', auto_score: 0, teacher_score: null, submitted_at: '2026-12-10T03:00:00Z' },
  ],
  practice: [
    { student_id: 'a', mode: 'listening', duration_seconds: 60, created_at: '2026-12-14T02:00:00Z' },
    { student_id: 'a', mode: 'listening', duration_seconds: 60, created_at: '2026-12-15T02:00:00Z' },
    { student_id: 'a', mode: 'reading', duration_seconds: 900, created_at: '2026-12-15T02:30:00Z' },
    // Sunday 23:30 VN still belongs to the week; Monday 00:30 VN does not.
    { student_id: 'a', mode: 'speaking', duration_seconds: 300, created_at: '2026-12-20T16:30:00Z' },
    { student_id: 'a', mode: 'writing', duration_seconds: 300, created_at: '2026-12-20T17:30:00Z' },
  ],
  escalations: [
    { created_at: '2026-12-15T00:00:00Z', answered_at: null },
    { created_at: '2026-12-10T00:00:00Z', answered_at: '2026-12-14T01:00:00Z' },
  ],
  events: [{ student_id: 'c', created_at: '2026-12-13T16:59:59Z' }, { student_id: 'gone', created_at: '2026-12-15T00:00:00Z' }],
  mastery: [
    { student_id: 'a', skill: 'listening', mastery_prob: 0.6 },
    { student_id: 'a', skill: 'writing', mastery_prob: 0.2 },
    { student_id: 'b', skill: 'writing', mastery_prob: 0.5 },
    { student_id: 'a', skill: 'speaking', mastery_prob: 0.3 },
  ],
}

describe('weekOf', () => {
  it('returns the Monday–Sunday VN week with UTC bounds', () => {
    expect(weekOf('2026-12-20')).toEqual({
      start: '2026-12-14', end: '2026-12-20',
      fromMs: Date.parse('2026-12-13T17:00:00Z'), toMs: Date.parse('2026-12-20T17:00:00Z'),
    })
    expect(weekOf('2026-12-14')?.start).toBe('2026-12-14')
  })

  it('rejects impossible dates', () => {
    expect(weekOf('2026-02-30')).toBeNull()
    expect(weekOf('not-a-date')).toBeNull()
  })
})

describe('weeklyReport', () => {
  it('judges a daily aim by every day of the week, not by Sunday', () => {
    const listen = (days: number[]) => days.map((d) => ({ student_id: 'a', mode: 'listening' as const, duration_seconds: 60, created_at: `2026-12-${d}T03:00:00Z` }))
    const status = (days: number[], now = '2026-12-22T03:00:00Z', joined_at = '2026-12-01T00:00:00Z', end_date = '2026-12-31') => weeklyReport({
      ...base, now, members: [{ student_id: 'a', joined_at }], practice: listen(days), attempts: [],
      aims: [{ ...aim, cadence: 'daily', end_date, target_tests: 0, target_listening: 1, target_writing: 0, target_speaking_mins: 0 }],
    }).facts.aim_status
    const only = (key: string) => ({ done: 0, on_track: 0, at_risk: 0, late: 0, [key]: 1 })
    expect(status([14, 15, 16, 17, 18, 19, 20])).toEqual(only('done'))
    expect(status([20])).toEqual(only('late'))
    expect(status([14, 15], '2026-12-16T01:00:00Z')).toEqual(only('on_track'))
    expect(status([15], '2026-12-16T01:00:00Z')).toEqual(only('at_risk'))
    expect(status([18, 19, 20], undefined, '2026-12-18T01:00:00Z')).toEqual(only('done')) // days before joining do not count
    expect(status([], undefined, '2026-12-18T01:00:00Z', '2026-12-16')).toEqual({ done: 0, on_track: 0, at_risk: 0, late: 0 }) // over before joining
  })

  it('computes the class week facts deterministically', () => {
    const { facts, inactiveStudentIds } = weeklyReport(base)
    expect(facts).toEqual({
      week_start: '2026-12-14',
      week_end: '2026-12-20',
      students: 3,
      active_students: 2,
      inactive_students: 1,
      aims: 1,
      // a did 2 listening this week (done); b and c did none and the week is over (late).
      aim_status: { done: 1, on_track: 0, at_risk: 0, late: 2 },
      tests_graded: 2,
      avg_test_score: 72.5,
      practice: { listening: 2, speaking: 1, writing: 0, image: 0, reading: 1 },
      escalations_opened: 1,
      escalations_answered: 1,
      weakest_skill: 'speaking',
    })
    expect(inactiveStudentIds).toEqual(['c'])
  })

  it('judges the running week as of now', () => {
    const { facts } = weeklyReport({ ...base, now: '2026-12-14T03:00:00Z' })
    expect(facts.aim_status).toEqual({ done: 1, on_track: 2, at_risk: 0, late: 0 })
  })

  it('handles an empty class', () => {
    const gone = 'removed'
    expect(weeklyReport({
      ...base,
      attempts: [...base.attempts, { ...base.attempts[0], student_id: gone, auto_score: 0 }],
      practice: [...base.practice, { ...base.practice[0], student_id: gone }],
      mastery: [...base.mastery, { student_id: gone, skill: 'listening', mastery_prob: 0 }],
    }).facts).toEqual(weeklyReport(base).facts)
    const { facts } = weeklyReport({ ...base, members: [], attempts: [], practice: [], events: [], escalations: [], mastery: [] })
    expect(facts).toMatchObject({ students: 0, active_students: 0, avg_test_score: null, weakest_skill: null, aim_status: { done: 0 } })
  })
})
