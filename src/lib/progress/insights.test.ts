import { describe, expect, it } from "vitest";
import { contentInsights, MIN_STUDENTS, TOP_SOURCES } from "./insights";

const cite = (title: string, chunkIndex: number, page?: number) => ({ title, chunkIndex, ...(page ? { page } : {}) });

describe("contentInsights (M8-12)", () => {
  it("stays hidden for classes under 5 active students", () => {
    expect(contentInsights([{ student_id: "a", response_type: "answer", citations: [cite("Unit 1", 0)] }], MIN_STUDENTS - 1))
      .toEqual({ hidden: true, students: 4 });
  });

  it("counts asks and distinct students per chunk, once per answer, ignoring malformed citations", () => {
    const result = contentInsights([
      { student_id: "a", response_type: "answer", citations: [cite("Unit 1", 2, 4), cite("Unit 1", 2, 4), cite("Unit 2", 0)] },
      { student_id: "a", response_type: "answer", citations: [cite("Unit 1", 2, 4)] },
      { student_id: "b", response_type: "answer", citations: [cite("Unit 1", 2, 4), { title: 1 }, "x"] },
      { student_id: "c", response_type: "escalated", citations: null },
    ], 6);
    expect(result).toEqual({
      hidden: false, students: 6, questions: 4, escalated: 1,
      top: [
        { title: "Unit 1", chunkIndex: 2, page: 4, startMs: undefined, asks: 3, students: 2 },
        { title: "Unit 2", chunkIndex: 0, page: undefined, startMs: undefined, asks: 1, students: 1 },
      ],
    });
  });

  it("keeps only the top sources", () => {
    const turns = Array.from({ length: TOP_SOURCES + 3 }, (_, i) => ({ student_id: "a", response_type: "answer", citations: [cite("Doc", i)] }));
    const result = contentInsights(turns, 5);
    expect(!result.hidden && result.top).toHaveLength(TOP_SOURCES);
  });
});
