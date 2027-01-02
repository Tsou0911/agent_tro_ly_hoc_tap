import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../../api";

const retrieveMock = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("../../api", () => ({
  HttpError: class extends Error {},
  checkDb: (error: { message: string } | null) => {
    if (error) throw new Error(error.message);
  },
}));
vi.mock("../../rag/retriever", () => ({ retrieve: (...args: unknown[]) => retrieveMock(...args) }));
// Any LLM call in no-AI mode is a bug.
vi.mock("../../llm/client", () => ({
  complete: () => { throw new Error("LLM called"); },
  completeJson: () => { throw new Error("LLM called"); },
}));

const { noAiTutor } = await import("./no-ai");
const { vi: copy } = await import("../../i18n/vi");

const GROUP = "11111111-1111-4111-8111-111111111111";
const escalations: Record<string, unknown>[] = [];
let recentOpen: { id: string } | null = null;

function ctx(): Session {
  const db = {
    from: (table: string) => table === "materials"
      ? { select: () => ({ eq: () => ({ in: async () => ({ data: [{ id: "m1", title: "Unit 1" }], error: null }) }) }) }
      : {
        select: () => {
          const q = { eq: () => q, gte: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data: recentOpen, error: null }) };
          return q;
        },
        insert: (row: Record<string, unknown>) => {
          escalations.push(row);
          return { select: () => ({ single: async () => ({ data: { id: "esc-1" }, error: null }) }) };
        },
      },
  };
  return { db, user: { id: "student-1" }, role: "student" } as unknown as Session;
}

beforeEach(() => {
  retrieveMock.mockReset();
  escalations.length = 0;
  recentOpen = null;
});

describe("noAiTutor", () => {
  it("returns verbatim excerpts with citations and escalates to the teacher", async () => {
    retrieveMock.mockResolvedValue([
      { id: "c1", material_id: "m1", chunk_index: 2, content: "Present perfect: have + past participle." },
      { id: "c2", material_id: "m1", chunk_index: 5, content: "x".repeat(900) },
      { id: "c3", material_id: "m1", chunk_index: 7, content: "third" },
    ]);
    const res = await noAiTutor(ctx(), { group_id: GROUP, question: "How do I form the present perfect?" });
    expect(res.type).toBe("no_ai");
    expect(res.citations).toEqual([{ title: "Unit 1", chunkIndex: 2 }, { title: "Unit 1", chunkIndex: 5 }]);
    expect(res.answer).toContain("Present perfect: have + past participle. [Nguồn: Unit 1 - Đoạn 2]");
    expect(res.answer).toContain(`${"x".repeat(600)}…`);
    expect(res.answer).not.toContain("third");
    expect(res.escalation_id).toBe("esc-1");
    expect(escalations[0]).toMatchObject({ group_id: GROUP, student_id: "student-1", ai_context: copy.ai.noAiContext(2) });
  });

  it("M6-05: cites the page or timestamp when the chunk has one", async () => {
    retrieveMock.mockResolvedValue([
      { id: "c1", material_id: "m1", chunk_index: 2, content: "Page text.", page: 3, start_ms: null },
      { id: "c2", material_id: "m1", chunk_index: 5, content: "Audio text.", page: null, start_ms: 135_000 },
    ]);
    const res = await noAiTutor(ctx(), { group_id: GROUP, question: "present perfect" });
    expect(res.citations).toEqual([{ title: "Unit 1", chunkIndex: 2, page: 3 }, { title: "Unit 1", chunkIndex: 5, startMs: 135_000 }]);
    expect(res.answer).toContain("Page text. [Nguồn: Unit 1 - Đoạn 2 - trang 3]");
    expect(res.answer).toContain("Audio text. [Nguồn: Unit 1 - Đoạn 5 - 02:15]");
  });

  it("still escalates when nothing matches", async () => {
    retrieveMock.mockResolvedValue([]);
    const res = await noAiTutor(ctx(), { group_id: GROUP, question: "Anything?" });
    expect(res.answer.startsWith(copy.ai.noAiNoMatch)).toBe(true);
    expect(res.citations).toEqual([]);
    expect(escalations).toHaveLength(1);
  });

  it("reuses a recent open escalation instead of opening another", async () => {
    retrieveMock.mockResolvedValue([]);
    recentOpen = { id: "esc-old" };
    const res = await noAiTutor(ctx(), { group_id: GROUP, question: "hi again" });
    expect(res.escalation_id).toBe("esc-old");
    expect(escalations).toHaveLength(0);
  });

  it("keeps the do-my-work guardrail without escalating", async () => {
    const res = await noAiTutor(ctx(), { group_id: GROUP, question: "Write my essay for me so I can submit it" });
    expect(res.type).toBe("refused");
    expect(escalations).toHaveLength(0);
    expect(retrieveMock).not.toHaveBeenCalled();
  });
});
