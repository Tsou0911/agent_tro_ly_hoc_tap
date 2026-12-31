import type { ExamQuestion, QuestionType } from '@/types/database'

/** A section as the exam page receives it (M7-04). id null groups questions outside any section. Never has audio_path. */
export interface ExamSectionView {
  id: string | null
  title: string | null
  time_limit_mins: number | null
  passage: string | null
  has_audio: boolean
  max_plays: number | null
  plays_used: number
}

/** A question as the exam page receives it: seeded order, no correct_answer or rubric. */
export interface ExamQuestionView {
  id: string
  section_id: string | null
  question_type: QuestionType
  prompt: string
  options: string[]
  points: number
}

/**
 * Sections in exam order: exam_questions already sorts by section order_index (no section first).
 * create_test_with_questions sets max_plays only for a section with audio, so max_plays marks has_audio.
 */
export function examSections(
  rows: readonly ExamQuestion[],
  plays: readonly { section_id: string; plays_used: number }[],
): ExamSectionView[] {
  const used = new Map(plays.map((p) => [p.section_id, p.plays_used]))
  const sections = new Map<string | null, ExamSectionView>()
  for (const q of rows) {
    if (sections.has(q.section_id)) continue
    sections.set(q.section_id, {
      id: q.section_id,
      title: q.section_title,
      time_limit_mins: q.section_time_limit_mins,
      passage: q.passage,
      has_audio: q.section_id !== null && q.max_plays !== null,
      max_plays: q.max_plays,
      plays_used: q.section_id ? used.get(q.section_id) ?? 0 : 0,
    })
  }
  return [...sections.values()]
}

/** Each run of three or more underscores in a gap_fill prompt is one blank; always at least one input. */
export function countBlanks(prompt: string): number {
  return Math.max(1, prompt.match(/_{3,}/g)?.length ?? 0)
}

function parseList(answer: string | undefined): unknown[] {
  try {
    const parsed: unknown = JSON.parse(answer ?? '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** gap_fill answer as stored and graded (learning_private.answer_share): a JSON array string, one entry per blank. */
export const packBlanks = (values: readonly string[]) => JSON.stringify(values)

export function unpackBlanks(answer: string | undefined, count: number): string[] {
  const parsed = parseList(answer)
  return Array.from({ length: count }, (_, i) => (typeof parsed[i] === 'string' ? (parsed[i] as string) : ''))
}

export function isAnswered(type: QuestionType, answer: string | undefined): boolean {
  if (type === 'gap_fill') return parseList(answer).some((v) => typeof v === 'string' && v.trim() !== '')
  return typeof answer === 'string' && answer.trim() !== ''
}

/** What a teacher types for a gap_fill key, "went / gone | home", as stored: blanks split at "|", accepted answers at " / ". Null: not one answer per blank. */
export function parseGapKey(text: string, blankCount: number): string | null {
  const blanks = text.split('|').map((s) => s.trim().split(/\s+\/\s+/).join(' | '))
  return blanks.length === blankCount && blanks.every(Boolean) ? packBlanks(blanks) : null
}

/** A student's gap_fill answer for reading: "went / … / home", an empty blank as "…". */
export const formatBlanks = (answer: string) =>
  parseList(answer).map((blank) => String(blank ?? '').trim() || '…').join(' / ')

/** The stored key as the teacher types it. */
export const formatGapKey = (key: string) =>
  parseList(key).map((blank) => String(blank).split(/\s*[|\n]\s*/).join(' / ')).join(' | ')
