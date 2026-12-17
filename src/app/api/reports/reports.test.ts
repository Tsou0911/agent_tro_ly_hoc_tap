import { beforeEach, describe, expect, it, vi } from "vitest";

const createClientMock = vi.fn();
const withLlmMock = vi.fn();
const completeJsonMock = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: createClientMock }));
vi.mock("@/lib/llm/resolve", () => ({ withLlm: withLlmMock }));
vi.mock("@/lib/llm/client", () => ({ completeJson: completeJsonMock }));

const { GET } = await import("./route");
const { HttpError } = await import("@/lib/api");

const TEACHER = "11111111-1111-4111-8111-111111111111";
const GROUP = "44444444-4444-4444-8444-444444444444";

/** Every query resolves to the table's rows; .single()/.maybeSingle() to the first row. */
function setup(role: "teacher" | "student") {
  const tables: Record<string, unknown[]> = {
    profiles: [{ id: "s1", role, full_name: "An" }],
    groups: [{ id: GROUP, teacher_id: TEACHER, language: "English" }],
    memberships: [{ student_id: "s1", joined_at: "2026-12-01T00:00:00Z" }],
    escalations: [{ created_at: "2026-12-15T00:00:00Z", answered_at: null }],
  };
  const from = (table: string) => {
    let single = false;
    const chain: object = new Proxy({}, {
      get: (_, prop) => {
        if (prop === "then") {
          const rows = tables[table] ?? [];
          return (resolve: (v: unknown) => void) => resolve({ data: single ? rows[0] ?? null : rows, error: null });
        }
        if (prop === "single" || prop === "maybeSingle") single = true;
        return () => chain;
      },
    });
    return chain;
  };
  createClientMock.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) }, from });
}

const get = (query: string) => GET(new Request(`http://app.test/api/reports?${query}`));

describe("GET /api/reports", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withLlmMock.mockImplementation((_group, _student, run) => run({ source: "trial" }));
  });

  it("is teacher-only", async () => {
    setup("student");
    expect((await get(`group_id=${GROUP}`)).status).toBe(403);
  });

  it("rejects an impossible week", async () => {
    setup("teacher");
    expect((await get(`group_id=${GROUP}&week=2026-02-30`)).status).toBe(400);
  });

  it("returns facts and only the commentary sentences grounded in them", async () => {
    setup("teacher");
    completeJsonMock.mockResolvedValue({ sentences: ["1 câu hỏi mới chờ trả lời.", "Lớp đạt 90% chỉ tiêu."] });
    const body = await (await get(`group_id=${GROUP}&week=2026-12-16`)).json();
    expect(body.facts).toMatchObject({ week_start: "2026-12-14", students: 1, active_students: 0, escalations_opened: 1 });
    expect(body.inactive).toEqual([{ id: "s1", name: "An" }]);
    expect(body.commentary).toEqual(["1 câu hỏi mới chờ trả lời."]);
    expect(withLlmMock.mock.calls[0][1]).toBeNull(); // teacher AI: no per-student share

    const again = await (await get(`group_id=${GROUP}&week=2026-12-15`)).json(); // same week, same facts
    expect(again.commentary).toEqual(["1 câu hỏi mới chờ trả lời."]);
    expect(withLlmMock).toHaveBeenCalledTimes(1); // a reload does not spend the trial cap again
  });

  it("still returns the facts in no-AI mode or when the model fails", async () => {
    setup("teacher");
    withLlmMock.mockImplementationOnce((_g, _s, _run, noAi) => noAi());
    const noAi = await (await get(`group_id=${GROUP}&week=2026-12-07`)).json(); // a week not cached above
    expect(noAi).toMatchObject({ commentary: null, no_ai: true, ai_error: null });

    withLlmMock.mockRejectedValueOnce(new HttpError(503, "busy"));
    const failed = await (await get(`group_id=${GROUP}&week=2026-12-07`)).json();
    expect(failed).toMatchObject({ commentary: null, no_ai: false, ai_error: "busy" });
    expect(failed.facts.students).toBe(1);
  });
});
