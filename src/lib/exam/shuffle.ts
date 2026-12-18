import { createHash } from 'node:crypto'

/**
 * Seeded exam order, identical to SQL `public.exam_questions` (supabase/schema.sql):
 * - questions: section order_index (no section first), then md5(seed || ':' || question_id) in "C" (code unit)
 *   order when shuffle_questions, else order_index;
 * - options: md5(seed || ':' || question_id || ':' || option_text) when shuffle_options.
 * md5 is over UTF-8 bytes as lowercase hex, like Postgres `md5(text)` on a UTF8 database.
 * Fixed vectors shared with supabase/tests/exams.sql live in shuffle.test.ts.
 */
export type Seed = number | bigint | string

export interface OrderableQuestion {
  id: string
  order_index: number
  /** order_index of the question's section, null when it has none. */
  section_order: number | null
}

export function seedKey(seed: Seed, ...parts: string[]): string {
  return createHash('md5').update([String(seed), ...parts].join(':'), 'utf8').digest('hex')
}

const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

export function orderQuestions<T extends OrderableQuestion>(seed: Seed, questions: readonly T[], shuffle: boolean): T[] {
  // uuid::text in Postgres is lowercase.
  const key = (q: T) => (shuffle ? seedKey(seed, q.id.toLowerCase()) : '')
  // Section order_index is > 0 (check constraint), so 0 puts section-less questions first like `nulls first`.
  return [...questions].sort(
    (a, b) => (a.section_order ?? 0) - (b.section_order ?? 0) || byCodeUnit(key(a), key(b)) || a.order_index - b.order_index,
  )
}

export function orderOptions(seed: Seed, questionId: string, options: readonly string[], shuffle: boolean): string[] {
  if (!shuffle) return [...options]
  const id = questionId.toLowerCase()
  return [...options].sort((a, b) => byCodeUnit(seedKey(seed, id, a), seedKey(seed, id, b)))
}
