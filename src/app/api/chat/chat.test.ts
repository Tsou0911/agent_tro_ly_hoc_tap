import { beforeEach, describe, expect, it, vi } from "vitest";

const STUDENT = "33333333-3333-4333-8333-333333333333";
const GROUP = "44444444-4444-4444-8444-444444444444";
const state = {
  user: STUDENT as string | null,
  locked: false,
  failSave: false as boolean | string,
  rows: [] as { role: string; content: string; response_type: string | null }[],
  inserts: [] as { table: string; values: unknown; options?: { defaultToNull?: boolean } }[],
};
const tutorMock = vi.fn();
const withLlmMock = vi.fn((_g: unknown, _s: unknown, run: (llm: unknown) => unknown) => run({}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/i18n/vi", () => import("../../../lib/i18n/vi"));
vi.mock("@/lib/api", () => import("../../../lib/api"));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: () => {} }));
vi.mock("@/lib/ai/tutor/history", () => import("../../../lib/ai/tutor/history"));
vi.mock("@/lib/ai/tutor/orchestrator", () => ({ tutor: (...args: unknown[]) => tutorMock(...args) }));
vi.mock("@/lib/ai/tutor/no-ai", () => ({ noAiTutor: vi.fn() }));
vi.mock("@/lib/llm/resolve", () => ({ withLlm: (...args: Parameters<typeof withLlmMock>) => withLlmMock(...args) }));

// Chainable fake: filters return the chain, awaiting it yields `rows` (newest first, like the real order).
function chain(rows: unknown) {
  const c: Record<string, unknown> = {};
  for (const name of ["select", "eq", "order", "limit"]) c[name] = () => c;
  c.maybeSingle = async () => ({ data: { id: GROUP, teacher_id: "t", language: "English" }, error: null });
  c.single = async () => ({ data: { role: "student" }, error: null });
  c.then = (resolve: (v: unknown) => void) => resolve({ data: rows, error: null });
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user ? { id: state.user } : null }, error: state.user ? null : { message: "no session" } }) },
    from: (table: string) => chain(table === "tutor_messages" ? [...state.rows].reverse() : []),
    rpc: async (name: string) => ({ data: name === "active_test_lock" ? state.locked : null, error: null }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      insert: async (values: unknown, options?: { defaultToNull?: boolean }) => {
        if (state.failSave) return { error: { message: "down", ...(typeof state.failSave === "string" && { code: state.failSave }) } };
        state.inserts.push({ table, values, options });
        return { error: null };
      },
    }),
  }),
}));

const { GET, POST } = await import("./route");
const { resetMessageGuard } = await import("../../../lib/ai/message-guard");
const { HttpError } = await import("../../../lib/api");
const post = (body: unknown) => POST(new Request("http://x/api/chat", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  state.user = STUDENT;
  state.locked = false;
  state.failSave = false;
  state.rows = [];
  state.inserts = [];
  tutorMock.mockReset();
  withLlmMock.mockClear();
  resetMessageGuard();
  vi.useRealTimers();
});

describe("/api/chat history (C-24)", () => {
  it("a full message history (daily cap) keeps the paid answer and logs no event", async () => {
    state.failSave = "P0001";
    tutorMock.mockResolvedValue({ type: "answer", answer: "Dùng since.", citations: [] });
    const res = await post({ group_id: GROUP, question: "since dùng thế nào?" });
    expect(res.status).toBe(200);
    expect((await res.json()).answer).toBe("Dùng since.");
    expect(state.inserts).toEqual([]);
  });

  it("AC5: POST without a session is 401 and writes nothing", async () => {
    state.user = null;
    expect((await post({ group_id: GROUP, question: "hi" })).status).toBe(401);
    expect(state.inserts).toEqual([]);
    expect(tutorMock).not.toHaveBeenCalled();
  });

  it("passes server history to the tutor and stores the user and assistant turns", async () => {
    state.rows = [
      { role: "user", content: "Present perfect là gì?", response_type: null },
      { role: "assistant", content: "have + V3", response_type: "answer" },
    ];
    tutorMock.mockResolvedValue({ type: "answer", answer: "Ví dụ: since 2020", citations: [{ title: "g.md", chunkIndex: 2 }] });
    const res = await post({ group_id: GROUP, question: "Cho thêm ví dụ với since", image: "data:image/png;base64,AAAA" });
    expect(res.status).toBe(200);
    expect(tutorMock.mock.calls[0][3]).toEqual([
      { role: "user", content: "Present perfect là gì?" },
      { role: "assistant", content: "have + V3" },
    ]);
    const saved = state.inserts.find((insert) => insert.table === "tutor_messages")?.values as Record<string, unknown>[];
    expect(saved.map((row) => [row.role, row.content, row.response_type])).toEqual([
      ["user", "Cho thêm ví dụ với since [ảnh]", undefined],
      ["assistant", "Ví dụ: since 2020", "answer"],
    ]);
    // The question keeps the request time; the answer comes later, by the same clock
    expect(saved[0].created_at).toEqual(expect.any(String));
    expect(String(saved[1].created_at) > String(saved[0].created_at)).toBe(true);
    expect(state.inserts.find((insert) => insert.table === "tutor_messages")?.options).toEqual({ defaultToNull: false });
  });

  it("rule 12: 423 during a test for POST and GET, with no tutor call or write", async () => {
    state.locked = true;
    expect((await post({ group_id: GROUP, question: "hi" })).status).toBe(423);
    expect((await GET(new Request(`http://x/api/chat?group_id=${GROUP}`))).status).toBe(423);
    expect(tutorMock).not.toHaveBeenCalled();
    expect(state.inserts).toEqual([]);
  });

  it("answers thanks by itself: no AI call, no strike, no reading activity", async () => {
    const body = await (await post({ group_id: GROUP, question: "Em cảm ơn cô ạ" })).json();
    expect(body).toMatchObject({ type: "offtopic", citations: [] });
    expect(tutorMock).not.toHaveBeenCalled();
    expect(state.inserts.map((insert) => insert.table)).toEqual(["tutor_messages"]);
  });

  it("returns only search steps of the trace and gives the tutor a time budget", async () => {
    tutorMock.mockResolvedValue({ type: "escalated", answer: "x", citations: [],
      trace: [{ action: "search", detail: "q" }, { action: "escalate", detail: "secret reason" }] });
    const body = await (await post({ group_id: GROUP, question: "Thì hiện tại hoàn thành?" })).json();
    expect(body.trace).toEqual([{ action: "search", detail: "q" }]);
    expect(tutorMock.mock.calls[0][2].deadlineAt).toBeGreaterThan(Date.now());
  });

  it("GET validates group_id and returns messages oldest first", async () => {
    expect((await GET(new Request("http://x/api/chat?group_id=nope"))).status).toBe(400);
    state.rows = [{ role: "user", content: "a", response_type: null }, { role: "assistant", content: "b", response_type: "answer" }];
    const body = await (await GET(new Request(`http://x/api/chat?group_id=${GROUP}`))).json();
    expect(body.messages.map((m: { content: string }) => m.content)).toEqual(["a", "b"]);
  });
});

describe("/api/chat message guard (M9-01)", () => {
  const ask = async (question: string, extra: object = {}) => {
    vi.setSystemTime(Date.now() + 3_000);
    const res = await post({ group_id: GROUP, question, ...extra });
    return { status: res.status, body: await res.json() };
  };
  const events = () => state.inserts.filter((insert) => insert.table === "activity_events");
  const answered = { type: "answer", answer: "have + V3", citations: [] };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    tutorMock.mockResolvedValue(answered);
  });

  it("AC1/AC10: code-settled messages never reach withLlm; off-topic ones are stored but log no doc_question", async () => {
    expect((await ask("???")).body.code).toBe("MESSAGE_JUNK");
    expect((await ask("Giá vàng hôm nay là bao nhiêu?")).body).toMatchObject({ type: "offtopic" });
    expect(withLlmMock).not.toHaveBeenCalled();
    expect(state.inserts.map((insert) => insert.table)).toEqual(["tutor_messages"]);
    const refused = await ask("Viết hộ em bài luận");
    expect(refused.body).toMatchObject({ type: "refused" });
    expect(refused.body).not.toHaveProperty("off_topic");
    expect(withLlmMock).not.toHaveBeenCalled();
    expect(events()).toHaveLength(1);
  });

  it("AC1: a repeated question and a double click stop before withLlm", async () => {
    expect((await ask("Present perfect là gì?")).status).toBe(200);
    expect((await post({ group_id: GROUP, question: "Past simple là gì?" })).status).toBe(429);
    expect(await ask("Present perfect là gì?")).toMatchObject({ status: 409, body: { code: "MESSAGE_DUPLICATE" } });
    expect(withLlmMock).toHaveBeenCalledTimes(1);
  });

  it("AC2/AC3: three strikes pause the tutor for 5 minutes, counting the classifier's out_of_scope", async () => {
    tutorMock.mockResolvedValueOnce({ type: "offtopic", answer: "x", citations: [], off_topic: true });
    const first = await ask("Cách nấu phở bò?");
    expect(first.body).not.toHaveProperty("off_topic");
    expect(events()).toHaveLength(0);
    await ask("Kể chuyện cười đi");
    expect((await ask("Nên mua coin nào?")).status).toBe(200);
    const paused = await ask("Present perfect là gì?");
    expect(paused).toMatchObject({ status: 429, body: { code: "CHAT_PAUSED" } });
    expect(paused.body.error).toContain("5 phút");
    vi.setSystemTime(Date.now() + 5 * 60_000);
    expect((await ask("Present perfect là gì?")).status).toBe(200);
  });

  it("AC2/AC3: a class question or a practice offer resets the count; a refusal keeps it", async () => {
    await ask("Kể chuyện cười đi");
    await ask("Nên mua coin nào?");
    tutorMock.mockResolvedValueOnce({ type: "offtopic", answer: "Mở Luyện tập", citations: [] });
    await ask("Cho em luyện nói nhé");
    await ask("Giá vàng hôm nay?");
    await ask("Soi kèo tối nay");
    await ask("Viết hộ em bài luận");
    await ask("Kể chuyện cười nữa đi");
    expect((await ask("Present perfect là gì?")).body.code).toBe("CHAT_PAUSED");
  });

  it("AC4: after 422 OCR_REQUIRED the same question goes through at once", async () => {
    const body = { group_id: GROUP, question: "Câu trong ảnh nghĩa là gì?", image: "data:image/png;base64,AAAA" };
    tutorMock.mockRejectedValueOnce(new HttpError(422, "ocr", "OCR_REQUIRED"));
    expect((await post(body)).status).toBe(422);
    expect((await post(body)).status).toBe(200);
    vi.setSystemTime(Date.now() + 3_000);
    expect((await post({ ...body, ocr_text: "Would you like some tea?" })).status).toBe(200);
  });

  it("AUD-03: after a no-AI answer the same question goes through at once, without a strike; an answered one stays guarded", async () => {
    tutorMock.mockResolvedValue({ type: "no_ai", answer: "x", citations: [] });
    const body = { group_id: GROUP, question: "Present perfect là gì?" };
    for (let i = 0; i < 4; i++) expect((await post(body)).status).toBe(200);
    tutorMock.mockResolvedValue(answered);
    expect((await ask(body.question)).status).toBe(200);
    expect((await ask(body.question)).body.code).toBe("MESSAGE_DUPLICATE");
  });

  it("a failed save does not count a strike, so sending again counts once", async () => {
    state.failSave = true;
    for (let i = 0; i < 4; i++) expect((await ask("Kể chuyện cười đi")).status).toBe(500);
    state.failSave = false;
    expect((await ask("Kể chuyện cười đi")).status).toBe(200);
    expect((await ask("Present perfect là gì?")).status).toBe(200);
  });

  it("AC9: during a test the answer is 423 for any text, without a strike", async () => {
    state.locked = true;
    for (let i = 0; i < 4; i++) expect(await ask("???")).toMatchObject({ status: 423, body: { code: "EXAM_LOCKED" } });
    state.locked = false;
    expect((await ask("Present perfect là gì?")).status).toBe(200);
  });
});
