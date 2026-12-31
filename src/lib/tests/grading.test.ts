import { describe, expect, it } from 'vitest'
import {
  getStudentTestStatus,
  gradeGapFill,
  gradeObjectiveAttempt,
  matchesShortAnswer,
  normalizeShortAnswer,
  summarizeStudentTests,
  timeRanOut,
  type GradableQuestion,
} from './grading'

describe('normalizeShortAnswer', () => {
  it('trims outer whitespace (including tabs, newlines, NBSP) and lowercases', () => {
    expect(normalizeShortAnswer('  Hello World \n\t ')).toBe('hello world')
    expect(normalizeShortAnswer('\u00A0Bonjour!\u00A0')).toBe('bonjour!')
    expect(normalizeShortAnswer('   ')).toBe('')
  })
})

describe('matchesShortAnswer', () => {
  it('matches exact trimmed case-insensitive answers', () => {
    expect(matchesShortAnswer('  PARIS ', 'paris')).toBe(true)
    expect(matchesShortAnswer('new york', '  New York  ')).toBe(true)
    expect(matchesShortAnswer('london', 'paris')).toBe(false)
  })

  it('supports pipe-separated and newline-separated accepted answers', () => {
    expect(matchesShortAnswer('  Colour ', 'color | colour')).toBe(true)
    expect(matchesShortAnswer('COLOR', 'color | colour')).toBe(true)
    expect(matchesShortAnswer('autumn', 'fall\nautumn')).toBe(true)
    expect(matchesShortAnswer('Fall', 'fall\r\nautumn')).toBe(true)
    expect(matchesShortAnswer('spring', 'fall\nautumn')).toBe(false)
  })

  it('rejects empty or whitespace-only submissions', () => {
    expect(matchesShortAnswer('', 'yes | ')).toBe(false)
    expect(matchesShortAnswer('   ', 'yes\n')).toBe(false)
    expect(matchesShortAnswer('anything', '')).toBe(false)
  })
})

describe('gradeObjectiveAttempt', () => {
  it('requires exact option string match for MCQ questions', () => {
    const questions: GradableQuestion[] = [
      { id: 'q1', question_type: 'mcq', correct_answer: 'Option A', points: 2 },
      { id: 'q2', question_type: 'mcq', correct_answer: 'Option B', points: 2 },
      { id: 'q3', question_type: 'mcq', correct_answer: 'Option C', points: 2 },
    ]

    const result = gradeObjectiveAttempt(questions, {
      q1: 'Option A',
      q2: 'option b', // different case -> wrong for MCQ
      q3: ' Option C ', // extra whitespace -> wrong for MCQ
    })

    expect(result.earnedPoints).toBe(2)
    expect(result.totalPoints).toBe(6)
    expect(result.autoScore).toBe(33.33)
    expect(result.hasEssay).toBe(false)
    expect(result.status).toBe('graded')
    expect(result.perQuestion).toEqual([
      {
        questionId: 'q1',
        questionType: 'mcq',
        submittedAnswer: 'Option A',
        isCorrect: true,
        earnedPoints: 2,
        maxPoints: 2,
      },
      {
        questionId: 'q2',
        questionType: 'mcq',
        submittedAnswer: 'option b',
        isCorrect: false,
        earnedPoints: 0,
        maxPoints: 2,
      },
      {
        questionId: 'q3',
        questionType: 'mcq',
        submittedAnswer: ' Option C ',
        isCorrect: false,
        earnedPoints: 0,
        maxPoints: 2,
      },
    ])
  })

  it('grades all-objective tests (MCQ + short_answer) immediately as graded', () => {
    const questions: GradableQuestion[] = [
      { id: 'q1', question_type: 'mcq', correct_answer: 'B', points: 1 },
      { id: 'q2', question_type: 'short_answer', correct_answer: 'go | went', points: 2 },
      { id: 'q3', question_type: 'short_answer', correct_answer: 'Good Morning', points: 1 },
    ]

    const result = gradeObjectiveAttempt(questions, {
      q1: 'B',
      q2: '  WENT  ',
      q3: 'good morning',
    })

    expect(result.earnedPoints).toBe(4)
    expect(result.totalPoints).toBe(4)
    expect(result.autoScore).toBe(100)
    expect(result.hasEssay).toBe(false)
    expect(result.status).toBe('graded')
    expect(result.perQuestion.every((item) => item.isCorrect === true)).toBe(true)
  })

  it('produces provisional autoScore and submitted status on mixed tests with essays', () => {
    const questions: GradableQuestion[] = [
      { id: 'q1', question_type: 'mcq', correct_answer: 'True', points: 1 },
      { id: 'q2', question_type: 'short_answer', correct_answer: 'because', points: 1 },
      { id: 'q3', question_type: 'essay', correct_answer: null, points: 4 },
    ]

    const result = gradeObjectiveAttempt(questions, {
      q1: 'True',
      q2: '  BECAUSE ',
      q3: 'My detailed essay response.',
    })

    // 2 / 6 = 33.3333... -> 33.33 provisional score, essay stays pending review
    expect(result.earnedPoints).toBe(2)
    expect(result.totalPoints).toBe(6)
    expect(result.autoScore).toBe(33.33)
    expect(result.hasEssay).toBe(true)
    expect(result.status).toBe('submitted')
    expect(result.perQuestion[2]).toEqual({
      questionId: 'q3',
      questionType: 'essay',
      submittedAnswer: 'My detailed essay response.',
      isCorrect: null,
      earnedPoints: 0,
      maxPoints: 4,
    })
  })

  it('handles missing, empty, and case-insensitive UUID answer keys cleanly', () => {
    const questions: GradableQuestion[] = [
      { id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', question_type: 'mcq', correct_answer: 'A', points: 2 },
      { id: 'q-short', question_type: 'short_answer', correct_answer: 'cat', points: 2 },
      { id: 'q-blank', question_type: 'short_answer', correct_answer: 'dog', points: 2 },
    ]

    const result = gradeObjectiveAttempt(questions, {
      'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE': 'A',
      'q-short': '   ',
    })

    expect(result.earnedPoints).toBe(2)
    expect(result.totalPoints).toBe(6)
    expect(result.autoScore).toBe(33.33)
    expect(result.perQuestion[1].isCorrect).toBe(false)
    expect(result.perQuestion[2]).toEqual({
      questionId: 'q-blank',
      questionType: 'short_answer',
      submittedAnswer: '',
      isCorrect: false,
      earnedPoints: 0,
      maxPoints: 2,
    })
  })

  it('rounds autoScore to 2 decimals and handles fractional points & empty question list', () => {
    const questions: GradableQuestion[] = [
      { id: 'q1', question_type: 'mcq', correct_answer: 'A', points: 0.1 },
      { id: 'q2', question_type: 'short_answer', correct_answer: 'ok', points: 0.2 },
      { id: 'q3', question_type: 'mcq', correct_answer: 'C', points: 0.3 },
    ]

    // 0.3 / 0.6 = 50% (clean even with 0.1 + 0.2 IEEE-754 float)
    const half = gradeObjectiveAttempt(questions, { q1: 'A', q2: 'OK', q3: 'wrong' })
    expect(half.earnedPoints).toBe(0.3)
    expect(half.totalPoints).toBe(0.6)
    expect(half.autoScore).toBe(50)

    const twoThirds = gradeObjectiveAttempt(
      [
        { id: 'a', question_type: 'mcq', correct_answer: '1', points: 2 },
        { id: 'b', question_type: 'mcq', correct_answer: '2', points: 1 },
      ],
      { a: '1', b: 'wrong' },
    )
    expect(twoThirds.autoScore).toBe(66.67)

    const empty = gradeObjectiveAttempt([], {})
    expect(empty).toEqual({
      earnedPoints: 0,
      totalPoints: 0,
      autoScore: 0,
      hasEssay: false,
      status: 'graded',
      perQuestion: [],
    })
  })
})

describe('exam question types (M7-02)', () => {
  it('gives gap_fill partial credit per blank with short-answer matching', () => {
    expect(gradeGapFill('[" WENT ","goes"]', '["went","gone"]')).toBe(0.5)
    expect(gradeGapFill('["went","Gone"]', '["went","gone | been"]')).toBe(1)
    expect(gradeGapFill('["went"]', '["went","gone","seen"]')).toBeCloseTo(1 / 3)
    expect(gradeGapFill('went', '["went"]')).toBe(0)
    expect(gradeGapFill('["went"]', 'not json')).toBe(0)
  })

  it('grades gap_fill, reading, listening and speaking in one attempt', () => {
    const questions: GradableQuestion[] = [
      { id: 'g', question_type: 'gap_fill', correct_answer: '["went","gone","seen"]', points: 3 },
      { id: 'r1', question_type: 'reading', correct_answer: 'Hue', options: ['Hue', 'Hanoi'], points: 1 },
      { id: 'r2', question_type: 'reading', correct_answer: 'old', options: [], points: 1 },
      { id: 'l', question_type: 'listening', correct_answer: 'B', options: ['A', 'B'], points: 1 },
      { id: 's', question_type: 'speaking', correct_answer: null, points: 4 },
    ]

    const result = gradeObjectiveAttempt(questions, {
      g: '["went","went","seen"]',
      r1: 'Hue',
      r2: ' OLD ',
      l: 'b',
      s: 'recording.webm',
    })

    expect(result.perQuestion.map((q) => [q.questionId, q.isCorrect, q.earnedPoints])).toEqual([
      ['g', false, 2],
      ['r1', true, 1],
      ['r2', true, 1],
      ['l', false, 0],
      ['s', null, 0],
    ])
    expect(result.earnedPoints).toBe(4)
    expect(result.totalPoints).toBe(10)
    expect(result.autoScore).toBe(40)
    expect(result.hasEssay).toBe(true)
    expect(result.status).toBe('submitted')
  })
})

describe('getStudentTestStatus & summarizeStudentTests', () => {
  const now = '2026-11-26T10:00:00Z'

  it('classifies graded, submitted, open, and overdue tests accurately', () => {
    expect(
      getStudentTestStatus(
        { id: 't1', due_date: '2026-11-20T00:00:00Z' },
        { status: 'graded' },
        now,
      ),
    ).toBe('graded')

    expect(
      getStudentTestStatus(
        { id: 't2', due_date: '2026-11-20T00:00:00Z' },
        { status: 'submitted' },
        now,
      ),
    ).toBe('submitted')

    // Exact boundary (due_date === now) is overdue
    expect(getStudentTestStatus({ id: 't3', due_date: now }, null, now)).toBe('overdue')
    expect(
      getStudentTestStatus({ id: 't4', due_date: '2026-11-25T23:59:59Z' }, undefined, now),
    ).toBe('overdue')

    // Future due_date or null due_date without attempt is open
    expect(
      getStudentTestStatus({ id: 't5', due_date: '2026-11-26T10:00:01Z' }, null, now),
    ).toBe('open')
    expect(getStudentTestStatus({ id: 't6', due_date: null }, null, now)).toBe('open')
  })

  it('summarizes counts and calculates averageGradedScore using teacher_score ?? auto_score', () => {
    const tests = [
      { id: 't1', due_date: '2026-11-20T00:00:00Z' }, // graded (auto 80, teacher null -> 80)
      { id: 't2', due_date: '2026-11-21T00:00:00Z' }, // graded (auto 50, teacher 90 -> 90)
      { id: 't3', due_date: '2026-11-22T00:00:00Z' }, // graded (auto 75, teacher 0 -> 0)
      { id: 't4', due_date: '2026-11-28T00:00:00Z' }, // submitted (pending review -> excluded from average)
      { id: 't5', due_date: '2026-11-29T00:00:00Z' }, // open
      { id: 't6', due_date: null }, // open
      { id: 't7', due_date: '2026-11-25T00:00:00Z' }, // overdue
    ]

    const attempts = [
      { test_id: 't1', status: 'graded' as const, auto_score: 80, teacher_score: null },
      { test_id: 't2', status: 'graded' as const, auto_score: 50, teacher_score: 90 },
      { test_id: 't3', status: 'graded' as const, auto_score: 75, teacher_score: 0 },
      { test_id: 't4', status: 'submitted' as const, auto_score: 100, teacher_score: null },
      { test_id: 'other-class-test', status: 'graded' as const, auto_score: 100, teacher_score: 100 },
    ]

    const summary = summarizeStudentTests(tests, attempts, now)
    // Graded scores: (80 + 90 + 0) / 3 = 56.6666... -> 56.67
    expect(summary).toEqual({
      total: 7,
      completed: 4,
      pending: 2,
      overdue: 1,
      averageGradedScore: 56.67,
    })
  })

  it('returns null averageGradedScore when only ungraded or no attempts exist', () => {
    expect(summarizeStudentTests([], [], now)).toEqual({
      total: 0,
      completed: 0,
      pending: 0,
      overdue: 0,
      averageGradedScore: null,
    })

    const onlySubmitted = summarizeStudentTests(
      [{ id: 't1', due_date: null }],
      [{ test_id: 't1', status: 'submitted', auto_score: 85, teacher_score: null }],
      now,
    )
    expect(onlySubmitted).toEqual({
      total: 1,
      completed: 1,
      pending: 0,
      overdue: 0,
      averageGradedScore: null,
    })
  })
})

describe('timeRanOut', () => {
  const now = '2026-12-30T10:00:00Z'
  it('is true only for an open session past its deadline', () => {
    expect(timeRanOut({ status: 'active', deadline: '2026-12-30T10:00:00Z' }, now)).toBe(true)
    expect(timeRanOut({ status: 'active', deadline: '2026-12-30T10:00:01Z' }, now)).toBe(false)
    expect(timeRanOut({ status: 'locked', deadline: '2026-12-30T09:00:00Z' }, now)).toBe(false)
    expect(timeRanOut(null, now)).toBe(false)
  })
})
