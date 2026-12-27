import { describe, expect, it } from "vitest"
import {
  clampPopoverPosition,
  findPinnedLog,
  logMatchesText,
  matchTierZeroKeywords,
  parsePinnedLogs,
  removePinnedLog,
  serializePinnedLogs,
  upsertPinnedLog,
} from "./highlight-ai"

describe("highlight-ai pinned explanation logs & tier-0 helpers", () => {
  it("upserts, finds by overlapping range or quote, serializes, and removes pinned AI logs", () => {
    const first = upsertPinnedLog([], {
      start: 10,
      end: 25,
      quote: "〜てしまう",
      question: "Explain grammar",
      answer: "Expresses completion or regret [Unit 3, p.2].",
      updatedAt: "2026-12-21T05:00:00Z",
    })
    expect(first).toHaveLength(1)
    expect(findPinnedLog(first, { start: 12, end: 20 })?.answer).toContain("completion")

    const updated = upsertPinnedLog(first, {
      start: 10,
      end: 25,
      quote: "〜てしまう",
      question: "Give example",
      answer: "忘れてしまった (I accidentally forgot).",
      updatedAt: "2026-12-21T05:05:00Z",
    })
    expect(updated).toHaveLength(1)
    expect(updated[0].answer).toContain("忘れてしまった")

    const roundTrip = parsePinnedLogs(serializePinnedLogs(updated))
    expect(roundTrip).toEqual(updated)

    expect(removePinnedLog(roundTrip, { start: 15, end: 18 })).toEqual([])
  })

  it("matches tier-0 teacher keywords inside Latin and CJK selections without spaces", () => {
    const keywords = [
      { id: "1", term: "てしまう", meaning_vi: "lỡ làm / hoàn tất", chunk_index: 1 },
      { id: "2", term: "present perfect", meaning_vi: "thì hiện tại hoàn thành", chunk_index: 1 },
      { id: "3", term: "unrelated", meaning_vi: "không liên quan", chunk_index: 2 },
    ]
    expect(matchTierZeroKeywords("昨日宿題を忘れてしまうところだった", keywords).map(k => k.id)).toEqual(["1"])
    expect(matchTierZeroKeywords("We use the Present Perfect here.", keywords).map(k => k.id)).toEqual(["2"])
  })

  it("clamps floating popover coordinates inside narrow 360px containers without horizontal overflow", () => {
    const box = { top: 100, left: 16, width: 328, height: 500 }
    // Selection near top-right edge of a 360px phone screen
    const pos = clampPopoverPosition({ top: 112, bottom: 134, left: 280, width: 50 }, box, 280, 52)
    // Should flip below selection because 112 - 100 - 60 < 4, and clamp left within box
    expect(pos.top).toBe(42)
    expect(pos.left).toBeGreaterThanOrEqual(8)
    expect(pos.left + 280).toBeLessThanOrEqual(box.width - 8)
  })
})

describe("logMatchesText", () => {
  it("drops an explanation made for another text", () => {
    const log = { start: 4, end: 8, quote: "bank", question: "", answer: "x", updatedAt: "" }
    expect(logMatchesText(log, "The Bank of the river")).toBe(true)
    expect(logMatchesText(log, "Many cats are sleeping")).toBe(false)
  })
})
