import { describe, expect, it } from 'vitest'
import { gradeGapFill } from '@/lib/tests/grading'
import { countBlanks, formatBlanks, formatGapKey, isAnswered, packBlanks, parseGapKey, unpackBlanks } from './answers'

describe('gap_fill answer helpers (M7-04)', () => {
  it('counts each run of three or more underscores as one blank, at least one', () => {
    expect(countBlanks('She ___ (live) here since ___.')).toBe(2)
    expect(countBlanks('I _____ home and have ___ out, ___!')).toBe(3)
    expect(countBlanks('No blank here, a_b or __ is not one.')).toBe(1)
  })

  it('packs one JSON array entry per blank, in the shape the grader reads', () => {
    const packed = packBlanks(['has lived', '2020'])
    expect(packed).toBe('["has lived","2020"]')
    expect(unpackBlanks(packed, 2)).toEqual(['has lived', '2020'])
    expect(gradeGapFill(packed, JSON.stringify(['has lived', '2020']))).toBe(1)
  })

  it('unpacks missing, short, malformed or non-string answers to empty blanks', () => {
    expect(unpackBlanks(undefined, 2)).toEqual(['', ''])
    expect(unpackBlanks('["went"]', 3)).toEqual(['went', '', ''])
    expect(unpackBlanks('not json', 1)).toEqual([''])
    expect(unpackBlanks('[1, "x"]', 2)).toEqual(['', 'x'])
  })

  it('treats a gap_fill answer as answered when any blank has text', () => {
    expect(isAnswered('gap_fill', packBlanks(['', ' ']))).toBe(false)
    expect(isAnswered('gap_fill', packBlanks(['', 'gone']))).toBe(true)
    expect(isAnswered('short_answer', '  ')).toBe(false)
    expect(isAnswered('mcq', 'a')).toBe(true)
    expect(isAnswered('essay', undefined)).toBe(false)
  })
})

describe('gap_fill key as the teacher types it', () => {
  it('is stored per blank and read back the same', () => {
    const key = parseGapKey('went / has gone | home', 2)
    expect(key).toBe('["went | has gone","home"]')
    expect(formatGapKey(key!)).toBe('went / has gone | home')
  })
  it('shows a student answer without the JSON, an empty blank as "…"', () => {
    expect(formatBlanks('["went","","home"]')).toBe('went / … / home')
    expect(formatBlanks('')).toBe('')
  })
  it('needs one answer for every blank', () => {
    expect(parseGapKey('went', 2)).toBeNull()
    expect(parseGapKey('went | ', 2)).toBeNull()
  })
})
