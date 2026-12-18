import { describe, expect, it } from "vitest";
import { vi as copy } from "../i18n/vi";
import { citationPlace, toCitation } from "./citation";

describe("citations with page / timestamp (M6-05)", () => {
  it("toCitation keeps page and start_ms only when the chunk has them", () => {
    expect(toCitation("Unit 1", { chunk_index: 2, page: null, start_ms: null })).toEqual({ title: "Unit 1", chunkIndex: 2 });
    expect(toCitation("Unit 1", { chunk_index: 2 })).toEqual({ title: "Unit 1", chunkIndex: 2 });
    expect(toCitation("a.pdf", { chunk_index: 4, page: 3 })).toEqual({ title: "a.pdf", chunkIndex: 4, page: 3 });
    expect(toCitation("a.mp3", { chunk_index: 1, start_ms: 0 })).toEqual({ title: "a.mp3", chunkIndex: 1, startMs: 0 });
  });

  it("citationPlace: page first, then mm:ss or h:mm:ss, else nothing", () => {
    expect(citationPlace({ page: 3, startMs: 5000 })).toBe("trang 3");
    expect(citationPlace({ startMs: 135_999 })).toBe("02:15");
    expect(citationPlace({ startMs: 0 })).toBe("00:00");
    expect(citationPlace({ startMs: 3_735_000 })).toBe("1:02:15");
    expect(citationPlace({})).toBeUndefined();
    expect(citationPlace({ page: null, startMs: null })).toBeUndefined();
  });

  it("labels add the place and stay unchanged without one", () => {
    expect(copy.tutor.citation("Unit 1", 2)).toBe("[Unit 1 · Đoạn 2]");
    expect(copy.tutor.citation("Unit 1", 2, citationPlace({ page: 3 }))).toBe("[Unit 1 · Đoạn 2 · trang 3]");
    expect(copy.ai.sourceLabel("a.mp3", 1)).toBe("[Nguồn: a.mp3 - Đoạn 1]");
    expect(copy.ai.sourceLabel("a.mp3", 1, citationPlace({ startMs: 135_000 }))).toBe("[Nguồn: a.mp3 - Đoạn 1 - 02:15]");
  });
});
