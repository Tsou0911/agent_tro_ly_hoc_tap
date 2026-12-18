import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { orderOptions, orderQuestions, seedKey } from './shuffle'

// Same rows and expected orders as supabase/tests/exams.sql, so TS and SQL are checked against one vector.
const id = (suffix: string) => `00000000-0000-4000-8000-0000000007${suffix}`
const questions = [
  { id: id('c1'), order_index: 1, section_order: null },
  { id: id('c2'), order_index: 2, section_order: null },
  { id: id('c3'), order_index: 3, section_order: null },
  { id: id('c4'), order_index: 4, section_order: 1 },
  { id: id('c5'), order_index: 5, section_order: 1 },
]
const options = ['has lived', 'lived', 'lives', 'đã sống']
const suffixes = (list: { id: string }[]) => list.map((q) => q.id.slice(-2)).join(',')

describe('seeded exam order (parity with SQL exam_questions)', () => {
  it('hashes like Postgres md5(text)', () => {
    expect(seedKey(42, id('c3'))).toBe('cf36650b541cf1b338e68c5bdc50199b')
    expect(seedKey(42n, id('c3'))).toBe(seedKey('42', id('c3')))
  })

  it('orders questions by section, then by seed', () => {
    expect(suffixes(orderQuestions(42, questions, true))).toBe('c3,c1,c2,c5,c4')
    expect(suffixes(orderQuestions(7, questions, true))).toBe('c3,c1,c2,c4,c5')
    expect(suffixes(orderQuestions(42, [...questions].reverse(), true))).toBe('c3,c1,c2,c5,c4')
    expect(suffixes(orderQuestions(42, questions.map((q) => ({ ...q, id: q.id.toUpperCase() })), true))).toBe('C3,C1,C2,C5,C4')
  })

  it('keeps teacher order without shuffle', () => {
    expect(suffixes(orderQuestions(42, [...questions].reverse(), false))).toBe('c1,c2,c3,c4,c5')
  })

  it('shuffles options by seed and question, including non-ASCII text', () => {
    expect(orderOptions(42, id('c1'), options, true)).toEqual(['lives', 'has lived', 'lived', 'đã sống'])
    expect(orderOptions(42, id('c1'), options, false)).toEqual(options)
  })

  it('exam code never imports the AI tutor (rule 12)', () => {
    const files = [...readdirSync('src/lib/exam').map((f) => `src/lib/exam/${f}`), 'src/lib/tests/grading.ts']
    for (const file of files) expect(readFileSync(file, 'utf8')).not.toMatch(/lib\/ai\//)
  })
})
