import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../api";

const completeJsonMock = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("../llm/client", () => ({
  completeJson: (...args: unknown[]) => completeJsonMock(...args),
  embed: async () => null,
  embeddingModel: () => null,
}));

const { draftTest, loadDraftSources, validateDraft, QUESTION_TYPES } = await import("./test-draft");

const MATERIAL = "33333333-3333-4333-8333-333333333333";
const C1 = { id: "44444444-4444-4444-8444-444444444444", material_id: MATERIAL, chunk_index: 2, content: "Present perfect: have/has + past participle, used with since and for.", title: "grammar.md" };
const C2 = { id: "55555555-5555-4555-8555-555555555555", material_id: MATERIAL, chunk_index: 3, content: "Past simple describes finished actions at a stated time.", title: "grammar.md" };
const llm = { source: "trial" as const, baseUrl: "http://llm.test/v1", apiKey: "k", models: { smart: ["s"], fast: ["f"], vision: [] } };
const mcq = { question_type: "mcq" as const, prompt: "She ___ here since 2020.", options: ["has lived", "lived", "lives"], correct_answer: "has lived", rubric: "", source_ids: ["S1"] };

beforeEach(() => completeJsonMock.mockReset());

describe("validateDraft (C-28)", () => {
  it("maps source labels to chunk ids and titles and normalizes fields", () => {
    const essay = { question_type: "essay" as const, prompt: "Write about your week.", options: ["x"], correct_answer: "x", rubric: "Uses past simple", source_ids: ["S2", "S2"] };
    const short = { question_type: "short_answer" as const, prompt: "Past participle of go?", options: ["a"], correct_answer: "gone", rubric: "r", source_ids: ["S1"] };
    const { questions, dropped } = validateDraft([mcq, essay, short], [C1, C2], QUESTION_TYPES, 10);
    expect(dropped).toBe(0);
    expect(questions[0]).toEqual({ ...mcq, points: 1, source_ids: [C1.id], sources: [{ title: "grammar.md", chunk_index: 2 }] });
    expect(questions[1]).toMatchObject({ options: [], correct_answer: "", rubric: "Uses past simple", source_ids: [C2.id] });
    expect(questions[2]).toMatchObject({ options: [], correct_answer: "gone", rubric: "" });
  });

  it("drops questions citing chunks that were not sent, or citing none", () => {
    const raw = [{ ...mcq, source_ids: ["S3"] }, { ...mcq, source_ids: ["S1", C1.id] }, { ...mcq, source_ids: [] }];
    expect(validateDraft(raw, [C1, C2], QUESTION_TYPES, 10)).toEqual({ questions: [], dropped: 3 });
  });

  it("drops malformed objective questions and essays without a rubric", () => {
    const bad = [
      { ...mcq, correct_answer: "has been" },
      { ...mcq, options: ["lived", "lived", "has lived"] },
      { ...mcq, options: ["has lived"] },
      { ...mcq, options: ["has lived", "a", "b", "c", "d", "e", "f"] },
      { ...mcq, options: ["has lived", "lived\nlives"] },
      { ...mcq, options: ["has lived", ""] },
      { ...mcq, question_type: "short_answer" as const, correct_answer: "" },
      { ...mcq, question_type: "essay" as const, rubric: "" },
    ];
    expect(validateDraft(bad, [C1], QUESTION_TYPES, 10)).toEqual({ questions: [], dropped: bad.length });
  });

  it("keeps only requested types and cuts to count", () => {
    const essay = { ...mcq, question_type: "essay" as const, rubric: "r" };
    const { questions, dropped } = validateDraft([essay, mcq, mcq, mcq], [C1], ["mcq"], 2);
    expect(questions).toHaveLength(2);
    expect(questions.every((q) => q.question_type === "mcq")).toBe(true);
    expect(dropped).toBe(1);
  });
});

describe("draftTest with a fake LLM", () => {
  it("sends chunks as S-labelled untrusted data and returns validated questions", async () => {
    completeJsonMock.mockResolvedValue({ questions: [mcq, { ...mcq, source_ids: ["S9"] }] });
    const result = await draftTest(llm, [C1, C2], { language: "English", count: 5, types: QUESTION_TYPES, topic: "since" });
    expect(result).toMatchObject({ dropped: 1, questions: [{ source_ids: [C1.id] }] });
    const [, tier, messages] = completeJsonMock.mock.calls[0];
    expect(tier).toBe("SMART");
    expect(messages[0].content).toContain("DỮ LIỆU");
    const user = JSON.parse(messages[1].content);
    expect(user.sources.map((s: { id: string }) => s.id)).toEqual(["S1", "S2"]);
    expect(messages[1].content).not.toContain(C1.id);
  });

  it("422 DRAFT_EMPTY when no question survives", async () => {
    completeJsonMock.mockResolvedValue({ questions: [{ ...mcq, correct_answer: "nope" }] });
    await expect(draftTest(llm, [C1], { language: "English", count: 3, types: QUESTION_TYPES }))
      .rejects.toMatchObject({ status: 422, code: "DRAFT_EMPTY" });
  });
});

describe("loadDraftSources", () => {
  function fakeCtx(chunks: unknown[]) {
    const calls: { table: string; filters: unknown[][] }[] = [];
    const db = {
      from: (table: string) => {
        const call = { table, filters: [] as unknown[][] };
        calls.push(call);
        const c: Record<string, unknown> = {};
        for (const name of ["select", "eq", "in", "order", "limit"]) c[name] = (...args: unknown[]) => { call.filters.push([name, ...args]); return c; };
        c.then = (resolve: (v: unknown) => void) => resolve({ data: table === "materials" ? [{ id: MATERIAL, title: "grammar.md" }] : chunks, error: null });
        return c;
      },
    };
    return { ctx: { db } as unknown as Session, calls };
  }
  const rows = [C2, C1].map(({ id, material_id, chunk_index, content }) => ({ id, material_id, chunk_index, content }));

  it("ranks chosen materials by topic and attaches titles", async () => {
    const { ctx, calls } = fakeCtx(rows);
    const sources = await loadDraftSources(ctx, "g", [MATERIAL], "present perfect since");
    expect(sources[0]).toEqual(C1);
    expect(calls[0].filters).toContainEqual(["in", "material_id", [MATERIAL]]);
    expect(calls[0].filters).toContainEqual(["eq", "group_id", "g"]);
  });

  it("returns [] without materials or topic and never reads titles", async () => {
    const { ctx, calls } = fakeCtx([]);
    expect(await loadDraftSources(ctx, "g", [MATERIAL])).toEqual([]);
    expect(calls.map((c) => c.table)).toEqual(["material_chunks"]);
  });
});
