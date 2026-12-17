import { beforeEach, describe, expect, it, vi } from "vitest";

const TEACHER = "11111111-1111-4111-8111-111111111111";
const GROUP = "44444444-4444-4444-8444-444444444444";
const TEST = "22222222-2222-4222-8222-222222222222";
const ATTEMPT = "33333333-3333-4333-8333-333333333333";
const QUESTION = "55555555-5555-4555-8555-555555555555";
const ESSAY = { id: QUESTION, question_type: "essay", prompt: "Describe your weekend.", rubric: "Past simple", points: 4 };
const SUGGESTION = { score: 9, criteria: [{ name: "Past simple", comment: "Đúng." }], feedback: "Tốt." };

const state = {
  role: "teacher", groupTeacher: TEACHER, ai: true, writes: [] as string[],
  question: ESSAY as Record<string, unknown> | null, answers: { [QUESTION]: "I went to the beach." } as Record<string, string>,
};
const completeJsonMock = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: () => {} }));
vi.mock("@/lib/llm/client", () => ({ completeJson: (...args: unknown[]) => completeJsonMock(...args) }));
vi.mock("@/lib/llm/resolve", () => ({
  withLlm: (_g: unknown, student: unknown, run: (llm: unknown) => unknown, noAi: () => unknown) => {
    if (student !== null) throw new Error("teacher-run AI must not charge a student");
    return state.ai ? run({}) : noAi();
  },
}));

function chain(table: string) {
  const c: Record<string, unknown> = {};
  for (const name of ["select", "eq", "in", "order", "limit"]) c[name] = () => c;
  for (const name of ["insert", "update", "upsert", "delete"]) c[name] = () => { state.writes.push(`${table}.${name}`); return c; };
  c.single = async () => ({ data: { role: state.role }, error: null });
  const rows: Record<string, unknown> = {
    groups: { id: GROUP, teacher_id: state.groupTeacher, language: "English" },
    tests: { id: TEST, group_id: GROUP },
    test_attempts: { id: ATTEMPT, test_id: TEST, answers: state.answers },
    test_questions: state.question,
  };
  c.maybeSingle = async () => ({ data: rows[table] ?? null, error: null });
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) },
    from: chain,
    rpc: async (name: string) => { state.writes.push(`rpc.${name}`); return { data: null, error: null }; },
  }),
}));

const { POST } = await import("./route");
const post = (body: unknown) => POST(new Request("http://x/api/tests/evaluate", { method: "POST", body: JSON.stringify(body) }));
const valid = { attempt_id: ATTEMPT, question_id: QUESTION };

beforeEach(() => {
  Object.assign(state, { role: "teacher", groupTeacher: TEACHER, ai: true, writes: [], question: ESSAY, answers: { [QUESTION]: "I went to the beach." } });
  completeJsonMock.mockReset().mockResolvedValue(SUGGESTION);
});

describe("POST /api/tests/evaluate (M7-06)", () => {
  it("students get 403 with no LLM call", async () => {
    state.role = "student";
    expect((await post(valid)).status).toBe(403);
    expect(completeJsonMock).not.toHaveBeenCalled();
  });

  it("a teacher of another group gets 403 with no LLM call", async () => {
    state.groupTeacher = "99999999-9999-4999-8999-999999999999";
    expect((await post(valid)).status).toBe(403);
    expect(completeJsonMock).not.toHaveBeenCalled();
  });

  it("400 on bad input", async () => {
    for (const body of [{ attempt_id: "x", question_id: QUESTION }, { ...valid, score: 1 }]) expect((await post(body)).status).toBe(400);
  });

  it("returns a clamped suggestion with the question's max points and writes nothing", async () => {
    const res = await post(valid);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...SUGGESTION, score: 4, max_points: 4 });
    expect(state.writes).toEqual([]);
    const user = JSON.parse(completeJsonMock.mock.calls[0]![2][1].content);
    expect(user).toMatchObject({ rubric: "Past simple", answer: "I went to the beach.", max_points: 4 });
  });

  it("no AI tier gives 422 NO_AI and no suggestion", async () => {
    state.ai = false;
    const res = await post(valid);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "NO_AI" });
    expect(completeJsonMock).not.toHaveBeenCalled();
  });

  it("refuses objective questions and empty answers without calling the LLM", async () => {
    state.question = { ...ESSAY, question_type: "mcq" };
    expect(await (await post(valid)).json()).toMatchObject({ code: "NOT_SUBJECTIVE" });
    state.question = ESSAY;
    state.answers = { [QUESTION]: "   " };
    expect(await (await post(valid)).json()).toMatchObject({ code: "NO_ANSWER" });
    expect(completeJsonMock).not.toHaveBeenCalled();
  });

  it("404 when the question is not in the attempt's test", async () => {
    state.question = null;
    expect((await post(valid)).status).toBe(404);
  });
});
