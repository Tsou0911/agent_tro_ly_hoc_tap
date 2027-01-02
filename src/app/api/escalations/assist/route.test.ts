import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/i18n/vi", () => import("../../../../lib/i18n/vi"));
vi.mock("@/lib/api", () => import("../../../../lib/api"));
vi.mock("@/lib/rate-limit", () => import("../../../../lib/rate-limit"));

const createClientMock = vi.fn();
const withLlmMock = vi.fn();
const retrieveMock = vi.fn();
const draftReplyMock = vi.fn();
const groupQuestionsMock = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/llm/resolve", () => ({ withLlm: withLlmMock }));
vi.mock("@/lib/rag/retriever", () => ({ retrieve: retrieveMock }));
vi.mock("@/lib/ai/teacher/escalation-assist", () => ({
  MAX_GROUPED: 50,
  draftReply: draftReplyMock,
  excerptDraft: vi.fn(),
  groupQuestions: groupQuestionsMock,
}));

const { POST } = await import("./route");
const { resetRateLimits } = await import("../../../../lib/rate-limit");

const TEACHER = "11111111-1111-4111-8111-111111111111";
const GROUP = "44444444-4444-4444-8444-444444444444";
const ESCALATION = "55555555-5555-4555-8555-555555555555";

/** Fake Supabase: select-only query chains, so any write from the route would throw. */
function setup({ role = "teacher", groupTeacher = TEACHER, open = [] as { id: string; question: string }[] } = {}) {
  const chain = (result: unknown) => {
    const q: Record<string, unknown> = {};
    for (const m of ["eq", "order", "in"]) q[m] = () => q;
    q.then = (resolve: (v: unknown) => void) => resolve(result);
    q.limit = async () => result;
    q.single = async () => result;
    q.maybeSingle = async () => result;
    return q;
  };
  const rows: Record<string, unknown> = {
    materials: { data: [
      { id: "m-open", release_at: null, prerequisite_id: null },
      { id: "m-later", release_at: "2999-01-01T00:00:00Z", prerequisite_id: null },
      { id: "m-after", release_at: null, prerequisite_id: "m-open" },
    ], error: null },
    material_completions: { data: [], error: null },
    profiles: { data: { role }, error: null },
    groups: { data: { id: GROUP, teacher_id: groupTeacher, language: "English" }, error: null },
  };
  createClientMock.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) },
    from: (table: string) => ({
      select: (cols: string) => chain(table !== "escalations" ? rows[table]
        : cols === "id,question" ? { data: open, error: null }
        : { data: { group_id: GROUP, question: "Mời lịch sự nói sao?" }, error: null }),
    }),
  });
}

const post = (body: unknown) => POST(new Request("http://localhost/api/escalations/assist", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  resetRateLimits();
  withLlmMock.mockImplementation((_group, _student, run) => run({ source: "trial" }));
});

describe("POST /api/escalations/assist", () => {
  it("rejects students with 403 before any retrieval or LLM call", async () => {
    setup({ role: "student" });
    const res = await post({ action: "draft", escalation_id: ESCALATION });
    expect(res.status).toBe(403);
    expect(retrieveMock).not.toHaveBeenCalled();
    expect(withLlmMock).not.toHaveBeenCalled();
  });

  it("rejects a teacher who does not own the escalation's group", async () => {
    setup({ groupTeacher: "99999999-9999-4999-8999-999999999999" });
    expect((await post({ action: "draft", escalation_id: ESCALATION })).status).toBe(403);
    expect((await post({ action: "group", group_id: GROUP })).status).toBe(403);
    expect(withLlmMock).not.toHaveBeenCalled();
  });

  it("validates the body", async () => {
    setup();
    expect((await post({ action: "draft", escalation_id: "nope" })).status).toBe(400);
    expect((await post({ action: "send", escalation_id: ESCALATION })).status).toBe(400);
  });

  it("drafts with teacher-run AI (no student quota) from chunks of the escalation's group", async () => {
    setup();
    // Rule 14: what the student cannot open yet must not reach the reply they get.
    retrieveMock.mockResolvedValue([{ id: "c1", material_id: "m-open" }, { id: "c2", material_id: "m-later" }, { id: "c3", material_id: "m-after" }]);
    draftReplyMock.mockResolvedValue({ mode: "ai", draft: "Nháp", citations: [] });
    const res = await post({ action: "draft", escalation_id: ESCALATION });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ mode: "ai", draft: "Nháp", citations: [] });
    expect(withLlmMock.mock.calls[0]!.slice(0, 2)).toEqual([{ id: GROUP, teacher_id: TEACHER, language: "English" }, null]);
    expect(retrieveMock.mock.calls[0]!.slice(1)).toEqual([GROUP, "Mời lịch sự nói sao?"]);
    expect(draftReplyMock.mock.calls[0]!.slice(2)).toEqual([GROUP, "Mời lịch sự nói sao?", [{ id: "c1", material_id: "m-open" }]]);
  });

  it("skips the LLM when fewer than two questions are open, and groups otherwise", async () => {
    setup({ open: [{ id: "e1", question: "a" }] });
    expect(await (await post({ action: "group", group_id: GROUP })).json()).toEqual({ ai: true, groups: [] });
    expect(withLlmMock).not.toHaveBeenCalled();

    const open = [{ id: "e1", question: "a" }, { id: "e2", question: "b" }];
    setup({ open });
    groupQuestionsMock.mockResolvedValue([{ label: "L", escalation_ids: ["e1", "e2"] }]);
    expect(await (await post({ action: "group", group_id: GROUP })).json()).toEqual({ ai: true, groups: [{ label: "L", escalation_ids: ["e1", "e2"] }] });
    expect(groupQuestionsMock.mock.calls[0]![1]).toEqual(open);
  });
});
