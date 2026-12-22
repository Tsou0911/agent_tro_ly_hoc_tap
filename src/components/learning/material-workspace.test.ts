import { describe, expect, it } from "vitest"
import { isPdfMaterial } from "./material-workspace"

describe("isPdfMaterial", () => {
  it("detects PDF materials by MIME type, title extension, or storage path", () => {
    expect(isPdfMaterial({ fileType: "application/pdf", title: "Unit 1", fileUrl: null })).toBe(true)
    expect(isPdfMaterial({ fileType: "", title: "Grammar-Notes.PDF", fileUrl: null })).toBe(true)
    expect(isPdfMaterial({ fileType: "", title: "Handout", fileUrl: "group1/abc123.pdf" })).toBe(true)
    expect(isPdfMaterial({ fileType: "audio/mpeg", title: "Track 1.mp3", fileUrl: "group1/t1.mp3" })).toBe(false)
    expect(isPdfMaterial({ fileType: "text/vtt", title: "Subtitles", fileUrl: "group1/s1.vtt" })).toBe(false)
  })
})
