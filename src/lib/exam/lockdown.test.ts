import { describe, expect, it } from 'vitest'
import { blockedKey, EventBuffer, MAX_BATCH } from './lockdown'

const at = new Date('2026-12-17T09:00:00Z')
const key = (k: string, mods: Partial<{ code: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) =>
  blockedKey({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods })

describe('EventBuffer (M8-04)', () => {
  it('numbers events after the last stored seq, so a reload continues the series', () => {
    const buffer = new EventBuffer(7)
    buffer.push('heartbeat', undefined, at)
    buffer.push('paste', { key: 'v' }, at)
    expect(buffer.take()).toEqual([
      { seq: 8, type: 'heartbeat', client_at: '2026-12-17T09:00:00.000Z' },
      { seq: 9, type: 'paste', client_at: '2026-12-17T09:00:00.000Z', meta: { key: 'v' } },
    ])
    expect(buffer.size).toBe(0)
  })

  it('hands out at most MAX_BATCH events, oldest first', () => {
    const buffer = new EventBuffer(0)
    for (let i = 0; i < MAX_BATCH + 3; i++) buffer.push('blur', undefined, at)
    expect(buffer.take().map(e => e.seq)).toEqual(Array.from({ length: MAX_BATCH }, (_, i) => i + 1))
    expect(buffer.take().map(e => e.seq)).toEqual([51, 52, 53])
  })

  it('puts a failed batch back in front with the same seq, so the retry is idempotent', () => {
    const buffer = new EventBuffer(0)
    buffer.push('copy', undefined, at)
    const failed = buffer.take()
    buffer.push('cut', undefined, at)
    buffer.putBack(failed)
    expect(buffer.take().map(e => [e.seq, e.type])).toEqual([[1, 'copy'], [2, 'cut']])
  })
})

describe('blockedKey (M8-02)', () => {
  it('catches DevTools and view-source shortcuts on Windows/Linux and Mac', () => {
    expect(key('F12')).toBe('devtools_key')
    for (const letter of ['I', 'J', 'C']) {
      expect(key(letter, { code: `Key${letter}`, ctrlKey: true, shiftKey: true })).toBe('devtools_key')
      expect(key('ˆ', { code: `Key${letter}`, metaKey: true, altKey: true })).toBe('devtools_key')
    }
    expect(key('u', { code: 'KeyU', ctrlKey: true })).toBe('devtools_key')
    expect(key('u', { code: 'KeyU', metaKey: true, altKey: true })).toBe('devtools_key')
  })

  it('catches PrintScreen and print', () => {
    expect(key('PrintScreen')).toBe('print_key')
    expect(key('p', { code: 'KeyP', ctrlKey: true })).toBe('print_key')
    expect(key('p', { code: 'KeyP', metaKey: true })).toBe('print_key')
  })

  it('leaves typing, copy/paste keys (handled as events) and AltGr characters alone', () => {
    expect(key('a', { code: 'KeyA' })).toBeNull()
    expect(key('I', { code: 'KeyI', shiftKey: true })).toBeNull()
    expect(key('c', { code: 'KeyC', ctrlKey: true })).toBeNull()
    expect(key('v', { code: 'KeyV', metaKey: true })).toBeNull()
    expect(key('ć', { code: 'KeyC', ctrlKey: true, altKey: true })).toBeNull()
    expect(key('Enter')).toBeNull()
  })
})
