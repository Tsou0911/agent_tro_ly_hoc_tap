import type { QuestionType } from '@/types/database'

export type TimeInput = Date | string | number

export type StudentTestStatus = 'graded' | 'submitted' | 'overdue' | 'open'

export interface GradableQuestion {
  id: string
  question_type: QuestionType
  correct_answer?: string | null
  /** reading/listening with options are graded like mcq, without options like short_answer. */
  options?: unknown
  points: number
}

export interface QuestionGradeResult {
  questionId: string
  questionType: QuestionType
  submittedAnswer: string
  /** null = teacher grades it (essay, speaking). gap_fill is true only when every blank is right. */
  isCorrect: boolean | null
  earnedPoints: number
  maxPoints: number
}

export interface AttemptGradeResult {
  earnedPoints: number
  totalPoints: number
  autoScore: number
  /** Has an essay or speaking question, so the teacher must finish grading. */
  hasEssay: boolean
  status: 'graded' | 'submitted'
  perQuestion: QuestionGradeResult[]
}

export interface StudentTestSummaryInput {
  id: string
  due_date: string | null
}

export interface StudentAttemptSummaryInput {
  test_id: string
  status: 'submitted' | 'graded'
  auto_score: number
  teacher_score: number | null
}

export interface StudentTestsSummary {
  total: number
  completed: number
  pending: number
  overdue: number
  averageGradedScore: number | null
}

function toEpochMs(value: TimeInput): number {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number') return value
  return Date.parse(value)
}

function roundPoints(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000
}

function roundScore(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * Normalizes a short-answer string to match `learning_private.fold_answer(...)`
 * in `supabase/schema.sql`.
 */
export function normalizeShortAnswer(text: string): string {
  if (typeof text !== 'string') return ''
  return text.replace(/[’‘`´ʼ′]/g, "'").normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase()
}

/**
 * Checks whether a submitted short answer matches the expected key, supporting
 * `|` or newline-separated accepted variants as well as exact trimmed
 * case-insensitive comparison.
 */
export function matchesShortAnswer(submitted: string, expected: string): boolean {
  const normalizedSubmitted = normalizeShortAnswer(submitted)
  if (!normalizedSubmitted || typeof expected !== 'string') return false

  if (normalizeShortAnswer(expected) === normalizedSubmitted) return true

  const accepted = expected
    .split(/[|\r\n]+/)
    .map(normalizeShortAnswer)
    .filter(Boolean)

  return accepted.includes(normalizedSubmitted)
}

/** A JSON array of strings, one per blank: the gap_fill key and the student's gap_fill answer. */
function parseBlanks(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.map((v) => (typeof v === 'string' ? v : '')) : []
  } catch {
    return []
  }
}

/** Share (0..1) of gap_fill blanks answered right; each blank matches like a short answer. */
export function gradeGapFill(submitted: string, expected: string): number {
  const keys = parseBlanks(expected)
  if (keys.length === 0) return 0
  const answers = parseBlanks(submitted)
  return keys.filter((key, i) => matchesShortAnswer(answers[i] ?? '', key)).length / keys.length
}

function resolveAnswer(
  questionId: string,
  answers: Readonly<Record<string, string | null | undefined>>,
  lowerAnswers: ReadonlyMap<string, string>,
): string {
  const exact = answers[questionId]
  if (typeof exact === 'string') return exact
  return lowerAnswers.get(questionId.toLowerCase()) ?? ''
}

/**
 * Deterministic objective grading (mcq/short_answer as `public.submit_test`, plus the M7 exam types):
 * - MCQ compares the exact option string (shuffled options do not matter)
 * - Short answer uses trimmed case-insensitive matching
 * - gap_fill: per-blank short-answer match, partial credit = points × blanks right / blanks
 * - reading/listening: exact option match when the question has options, else short answer
 * - Essay and speaking earn 0 auto points and leave status as `'submitted'`
 * - Auto score is `(earnedPoints / totalPoints) * 100` rounded to 2 decimals
 */
export function gradeObjectiveAttempt(
  questions: readonly GradableQuestion[],
  answers: Readonly<Record<string, string | null | undefined>>,
): AttemptGradeResult {
  const lowerAnswers = new Map<string, string>()
  for (const [key, value] of Object.entries(answers ?? {})) {
    if (typeof value === 'string') {
      lowerAnswers.set(key.toLowerCase(), value)
    }
  }

  let rawEarned = 0
  let rawTotal = 0
  let hasEssay = false

  const perQuestion: QuestionGradeResult[] = questions.map((question) => {
    const maxPoints =
      Number.isFinite(question.points) && question.points > 0 ? question.points : 0
    rawTotal += maxPoints

    const submittedAnswer = resolveAnswer(question.id, answers ?? {}, lowerAnswers)
    const expected = typeof question.correct_answer === 'string' ? question.correct_answer : ''

    if (question.question_type === 'essay' || question.question_type === 'speaking') {
      hasEssay = true
      return {
        questionId: question.id,
        questionType: question.question_type,
        submittedAnswer,
        isCorrect: null,
        earnedPoints: 0,
        maxPoints,
      }
    }

    const type = question.question_type
    const byOption =
      type === 'mcq' ||
      ((type === 'reading' || type === 'listening') && Array.isArray(question.options) && question.options.length > 0)
    const share =
      type === 'gap_fill'
        ? gradeGapFill(submittedAnswer, expected)
        : expected.length > 0 && (byOption ? submittedAnswer === expected : matchesShortAnswer(submittedAnswer, expected))
          ? 1
          : 0

    const earnedPoints = roundPoints(maxPoints * share)
    rawEarned += earnedPoints

    return {
      questionId: question.id,
      questionType: question.question_type,
      submittedAnswer,
      isCorrect: share === 1,
      earnedPoints,
      maxPoints,
    }
  })

  const earnedPoints = roundPoints(rawEarned)
  const totalPoints = roundPoints(rawTotal)
  const autoScore =
    totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 10000) / 100 : 0

  return {
    earnedPoints,
    totalPoints,
    autoScore,
    hasEssay,
    status: hasEssay ? 'submitted' : 'graded',
    perQuestion,
  }
}

/**
 * Classifies a student's status for a single test at `now`.
 * A submitted test is never considered overdue.
 */
export function getStudentTestStatus(
  test: StudentTestSummaryInput,
  attempt: Pick<StudentAttemptSummaryInput, 'status'> | null | undefined,
  now: TimeInput = new Date(),
): StudentTestStatus {
  if (attempt) {
    return attempt.status
  }
  if (test.due_date) {
    const dueMs = Date.parse(test.due_date)
    const nowMs = toEpochMs(now)
    if (Number.isFinite(dueMs) && Number.isFinite(nowMs) && dueMs <= nowMs) {
      return 'overdue'
    }
  }
  return 'open'
}

/** The student left an exam and its time is over: the server still accepts a submit, which grades the autosaved answers. */
export function timeRanOut(session: { status: string; deadline: string | null } | null | undefined, now: TimeInput = new Date()): boolean {
  return session?.status === 'active' && session.deadline !== null && Date.parse(session.deadline) <= toEpochMs(now)
}

/** M7-08: when a student may see their mistakes; the same rule as SQL `my_test_review`, which enforces it. */
export function reviewOpen(status: 'submitted' | 'graded', dueDate: string | null, now: TimeInput = new Date()): boolean {
  return status === 'graded' && dueDate !== null && Date.parse(dueDate) <= toEpochMs(now)
}

/**
 * Computes deterministic KPI summary counts and average graded score
 * for a student's published tests in a class.
 */
export function summarizeStudentTests(
  tests: readonly StudentTestSummaryInput[],
  attempts: readonly StudentAttemptSummaryInput[],
  now: TimeInput = new Date(),
): StudentTestsSummary {
  const attemptByTestId = new Map<string, StudentAttemptSummaryInput>()
  for (const attempt of attempts) {
    const existing = attemptByTestId.get(attempt.test_id)
    if (!existing || (existing.status !== 'graded' && attempt.status === 'graded')) {
      attemptByTestId.set(attempt.test_id, attempt)
    }
  }

  const nowMs = toEpochMs(now)
  let completed = 0
  let pending = 0
  let overdue = 0
  let gradedSum = 0
  let gradedCount = 0

  for (const test of tests) {
    const attempt = attemptByTestId.get(test.id)
    const status = getStudentTestStatus(test, attempt, nowMs)

    if (status === 'graded' || status === 'submitted') {
      completed += 1
      if (status === 'graded' && attempt) {
        const finalScore = attempt.teacher_score ?? attempt.auto_score
        if (Number.isFinite(finalScore)) {
          gradedSum += finalScore
          gradedCount += 1
        }
      }
    } else if (status === 'overdue') {
      overdue += 1
    } else {
      pending += 1
    }
  }

  return {
    total: tests.length,
    completed,
    pending,
    overdue,
    averageGradedScore: gradedCount > 0 ? roundScore(gradedSum / gradedCount) : null,
  }
}
