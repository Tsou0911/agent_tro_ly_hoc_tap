import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../../api";
import type { LlmConfig } from "../../llm/client";

vi.mock("server-only", () => ({}));
vi.mock("../../api", () => ({
  HttpError: class HttpError extends Error {
    constructor(readonly status: number, message: string, readonly code?: string) {
      super(message);
    }
  },
  checkDb: (error: { message: string } | null) => {
    if (error) throw new Error(error.message);
  },
}));

const { draftReply, excerptDraft, groupQuestions, sanitizeGroups } = await import("./escalation-assist");
const { vi: copy } = await import("../../i18n/vi");

const GROUP = "11111111-1111-4111-8111-111111111111";
const C1 = "44444444-4444-4444-8444-444444444441";
const C2 = "44444444-4444-4444-8444-444444444442";
const OUTSIDE = "44444444-4444-4444-8444-444444444449";
const chunks = [
  { id: C1, material_id: "m1", chunk_index: 2, content: "Use 'Would you like...' to make polite offers." },
  { id: C2, material_id: "m1", chunk_index: 5, content: "x".repeat(900) },
  { id: "c3", material_id: "m1", chunk_index: 7, content: "third" },
];
const llm: LlmConfig = { source: "trial", baseUrl: "https://llm.test/v1", apiKey: "k", models: { smart: ["s"], fast: ["f"], vision: [] } };

/** Read-only fake: only select chains exist, so any write from the module would throw. */
function ctx(): Session {
  const db = {
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          in: async (_col: string, ids: string[]) => ({
            data: table === "material_chunks"
              ? chunks.filter((c) => ids.includes(c.id))
              : [{ id: "m1", title: "Unit 1" }].filter((m) => ids.includes(m.id)),
            error: null,
          }),
        }),
      }),
    }),
  };
  return { db, user: { id: "teacher-1" }, role: "teacher" } as unknown as Session;
}

let fetchMock: ReturnType<typeof vi.fn>;
const reply = (payload: unknown) => () =>
  Promise.resolve(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(payload) } }] }), { status: 200 }));
const sentUserJson = (call = 0) => JSON.parse(JSON.parse((fetchMock.mock.calls[call]![1] as RequestInit).body as string).messages[1].content);

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("sanitizeGroups", () => {
  it("maps refs to ids, drops unknown refs and repeats, and drops empty groups", () => {
    const ids = ["a", "b", "c"];
    expect(sanitizeGroups([
      { label: "Thì hiện tại", refs: [1, 2, 2] },
      { label: "Trùng", refs: [2, 0, 9, -1] },
      { label: "Phát âm", refs: [3, 1] },
    ], ids)).toEqual([
      { label: "Thì hiện tại", escalation_ids: ["a", "b"] },
      { label: "Phát âm", escalation_ids: ["c"] },
    ]);
  });
});

describe("draftReply", () => {
  it("retries once when a citation is outside the retrieved set, then returns a labelled draft", async () => {
    fetchMock
      .mockImplementationOnce(reply({ parts: [{ text: "Bịa", source_ids: [OUTSIDE] }] }))
      .mockImplementationOnce(reply({ parts: [{ text: "Dùng Would you like để mời lịch sự.", source_ids: [C1] }] }));
    const res = await draftReply(ctx(), llm, GROUP, "Mời lịch sự nói sao?", chunks);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res).toEqual({
      mode: "ai",
      draft: "Dùng Would you like để mời lịch sự. [Nguồn: Unit 1 - Đoạn 2]",
      citations: [{ title: "Unit 1", chunkIndex: 2 }],
    });
    expect(sentUserJson().sources.map((s: { id: string }) => s.id)).toEqual([C1, C2, "c3"]);
  });

  it("gives a friendly error after the retry still cites outside the retrieved set", async () => {
    fetchMock.mockImplementation(reply({ parts: [{ text: "Bịa", source_ids: [OUTSIDE] }] }));
    await expect(draftReply(ctx(), llm, GROUP, "q", chunks)).rejects.toMatchObject({ status: 502, message: copy.llm.invalidResponse });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns no_source without calling the LLM when nothing was retrieved, and when the LLM finds the sources irrelevant", async () => {
    expect(await draftReply(ctx(), llm, GROUP, "q", [])).toEqual({ mode: "no_source", draft: "", citations: [] });
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockImplementationOnce(reply({ parts: [] }));
    expect((await draftReply(ctx(), llm, GROUP, "q", chunks)).mode).toBe("no_source");
  });
});

describe("excerptDraft (no-AI mode)", () => {
  it("returns the two closest passages verbatim with source labels and no LLM call", async () => {
    const res = await excerptDraft(ctx(), GROUP, chunks);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(res.mode).toBe("excerpts");
    expect(res.draft).toContain("Use 'Would you like...' to make polite offers. [Nguồn: Unit 1 - Đoạn 2]");
    expect(res.draft).toContain(`${"x".repeat(600)}… [Nguồn: Unit 1 - Đoạn 5]`);
    expect(res.draft).not.toContain("third");
    expect(res.citations).toEqual([{ title: "Unit 1", chunkIndex: 2 }, { title: "Unit 1", chunkIndex: 5 }]);
    expect((await excerptDraft(ctx(), GROUP, [])).mode).toBe("no_source");
  });
});

describe("groupQuestions", () => {
  it("sends numbered refs instead of ids and keeps each valid id once", async () => {
    fetchMock.mockImplementationOnce(reply({ groups: [{ label: "Lời mời", refs: [1, 3] }, { label: "Khác", refs: [3, 2, 7] }] }));
    const items = [{ id: "e1", question: "Mời sao?" }, { id: "e2", question: "Phát âm th?" }, { id: "e3", question: "y".repeat(800) }];
    const groups = await groupQuestions(llm, items);
    expect(groups).toEqual([
      { label: "Lời mời", escalation_ids: ["e1", "e3"] },
      { label: "Khác", escalation_ids: ["e2"] },
    ]);
    const sent = sentUserJson().questions;
    expect(sent.map((q: { ref: number }) => q.ref)).toEqual([1, 2, 3]);
    expect(JSON.stringify(sent)).not.toContain("e1");
    expect(sent[2].question).toHaveLength(500);
  });
});
