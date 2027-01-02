import { beforeEach, describe, expect, it, vi } from "vitest";

const completeJsonMock = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("../llm/client", () => ({
  completeJson: (...args: unknown[]) => completeJsonMock(...args),
}));

const {
  draftPracticeKeywords,
  draftPracticeQuestions,
  gradePracticeAnswers,
  sourcesForPart,
  validateKeywords,
} = await import("./practice-set");

const MATERIAL = "88888888-8888-4888-8888-888888888888";
const SOURCES = [
  { id: "c1", material_id: MATERIAL, chunk_index: 2, content: "The history of glass began in ancient Mesopotamia.", title: "Glass" },
  { id: "c2", material_id: MATERIAL, chunk_index: 3, content: "Roman artisans perfected blown glass vessels.", title: "Glass" },
];

beforeEach(() => {
  completeJsonMock.mockReset();
});

describe("practice-set pure helpers and AI drafting (M9-03 B)", () => {
  it("validateKeywords drops hallucinated terms, unknown sources, and duplicates (AC13)", () => {
    const { items, dropped } = validateKeywords(
      [
        { term: "Mesopotamia", meaning_vi: "Lưỡng Hà", source_id: "S1" },
        { term: "mesopotamia", meaning_vi: "Trùng chữ hoa/thường", source_id: "S1" },
        { term: "plastic", meaning_vi: "Không có trong đoạn", source_id: "S1" },
        { term: "blown glass", meaning_vi: "Thủy tinh thổi", source_id: "S2" },
        { term: "Roman", meaning_vi: "Nguồn không tồn tại", source_id: "S9" },
      ],
      SOURCES,
      ["ancient"],
      ["k1"],
      15,
    );
    expect(items).toEqual([
      { id: "k2", term: "Mesopotamia", meaning_vi: "Lưỡng Hà", chunk_index: 2 },
      { id: "k3", term: "blown glass", meaning_vi: "Thủy tinh thổi", chunk_index: 3 },
    ]);
    expect(dropped).toBe(3);
  });

  it("draftPracticeKeywords throws 422 DRAFT_EMPTY when nothing survives validation", async () => {
    completeJsonMock.mockResolvedValue({
      keywords: [{ term: "not in text", meaning_vi: "sai", source_id: "S1" }],
    });
    await expect(
      draftPracticeKeywords({} as never, SOURCES, { language: "English", remaining: 10, existingTerms: [], existingIds: [] }),
    ).rejects.toMatchObject({ status: 422, code: "DRAFT_EMPTY" });
  });

  it("draftPracticeQuestions reuses draftTest and keeps only grounded mcq/short_answer", async () => {
    completeJsonMock.mockResolvedValue({
      questions: [
        { question_type: "mcq", prompt: "Where did glass begin?", options: ["Mesopotamia", "Mars"], correct_answer: "Mesopotamia", rubric: "", source_ids: ["S1"] },
        { question_type: "short_answer", prompt: "Roman artisans perfected ____ vessels.", options: [], correct_answer: "blown glass", rubric: "", source_ids: ["S2"] },
        { question_type: "mcq", prompt: "Bad source", options: ["A", "B"], correct_answer: "A", rubric: "", source_ids: ["S99"] },
        { question_type: "essay", prompt: "Essay not allowed", options: [], correct_answer: "", rubric: "r", source_ids: ["S1"] },
      ],
    });
    const out = await draftPracticeQuestions({} as never, SOURCES, { language: "English", remaining: 5, existingIds: ["q1"] });
    expect(out.items).toEqual([
      { id: "q2", question_type: "mcq", prompt: "Where did glass begin?", options: ["Mesopotamia", "Mars"], chunk_index: 2 },
      { id: "q3", question_type: "short_answer", prompt: "Roman artisans perfected ____ vessels.", options: [], chunk_index: 3 },
    ]);
    expect(out.answers).toEqual({ q2: "Mesopotamia", q3: "blown glass" });
    expect(out.dropped).toBe(2);
  });

  it("sourcesForPart splits long materials via passageParts and selects the chosen part", () => {
    const longA = "A".repeat(10_000);
    const longB = "B".repeat(10_000);
    const rows = [
      { id: "r1", chunk_index: 0, content: longA, page: 1 },
      { id: "r2", chunk_index: 1, content: longB, page: 2 },
    ];
    const part1 = sourcesForPart(rows, MATERIAL, "Long", 1);
    expect(part1.partCount).toBe(2);
    expect(part1.sources).toHaveLength(1);
    expect(part1.sources[0].chunk_index).toBe(1);
  });

  it("gradePracticeAnswers grades deterministically and never returns expected answers (AC12)", () => {
    const items = [
      { id: "q1", question_type: "mcq" as const, prompt: "Q1", options: ["A", "B"], chunk_index: 2 },
      { id: "q2", question_type: "short_answer" as const, prompt: "Q2", options: [], chunk_index: 4 },
      { id: "q3", question_type: "short_answer" as const, prompt: "Part 2 Q", options: [], chunk_index: 20 },
    ];
    const answers = { q1: "A", q2: "have gone|went", q3: "secret_p2" };

    expect(gradePracticeAnswers(items, answers, { q1: "   " })).toBeNull();

    const graded = gradePracticeAnswers(items, answers, { q1: "A", q2: "wrong" });
    expect(graded).toEqual({
      results: [
        { id: "q1", correct: true, chunk_index: 2 },
        { id: "q2", correct: false, chunk_index: 4 },
      ],
      score: 50,
    });
    expect(JSON.stringify(graded)).not.toContain("have gone");
    expect(JSON.stringify(graded)).not.toContain("secret_p2");
  });
});
