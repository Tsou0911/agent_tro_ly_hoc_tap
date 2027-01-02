import { beforeEach, describe, expect, it, vi } from "vitest";

const TEACHER = "11111111-1111-4111-8111-111111111111";
const GROUP = "44444444-4444-4444-8444-444444444444";
const MATERIAL = "33333333-3333-4333-8333-333333333333";
const CHUNK = { id: "55555555-5555-4555-8555-555555555555", material_id: MATERIAL, chunk_index: 1, content: "Present perfect: have/has + past participle." };
const MCQ = { question_type: "mcq", prompt: "I ___ finished.", options: ["have", "has"], correct_answer: "have", rubric: "", explanation: "I goes with have.", focus: "Present perfect", source_ids: ["S1"] };

const state = { role: "teacher", groupTeacher: TEACHER, chunks: [CHUNK] as unknown[], ai: true, writes: [] as string[] };
const completeJsonMock = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: () => {} }));
vi.mock("@/lib/llm/client", () => ({
  completeJson: (...args: unknown[]) => completeJsonMock(...args),
  embed: async () => null,
  embeddingModel: () => null,
}));
vi.mock("@/lib/llm/resolve", () => ({
  withLlm: (_g: unknown, _s: unknown, run: (llm: unknown) => unknown, noAi: () => unknown) => (state.ai ? run({}) : noAi()),
}));

function chain(table: string) {
  const c: Record<string, unknown> = {};
  for (const name of ["select", "eq", "in", "order", "limit"]) c[name] = () => c;
  for (const name of ["insert", "update", "upsert", "delete"]) c[name] = () => { state.writes.push(`${table}.${name}`); return c; };
  c.single = async () => ({ data: { role: state.role }, error: null });
  c.maybeSingle = async () => ({ data: { id: GROUP, teacher_id: state.groupTeacher, language: "English" }, error: null });
  const rows = table === "material_chunks" ? state.chunks : table === "materials" ? [{ id: MATERIAL, title: "grammar.md" }] : [];
  c.then = (resolve: (v: unknown) => void) => resolve({ data: rows, error: null });
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) },
    from: chain,
    rpc: async (name: string) => { state.writes.push(`rpc.${name}`); return { data: null, error: null }; },
  }),
}));

const { GET, POST } = await import("./route");
const post = (body: unknown) => POST(new Request("http://x/api/tests/draft", { method: "POST", body: JSON.stringify(body) }));
const valid = { group_id: GROUP, material_ids: [MATERIAL], count: 3 };

beforeEach(() => {
  Object.assign(state, { role: "teacher", groupTeacher: TEACHER, chunks: [CHUNK], ai: true, writes: [] });
  completeJsonMock.mockReset().mockResolvedValue({ questions: [MCQ, { ...MCQ, source_ids: ["S7"] }] });
});

describe("/api/tests/draft (C-28)", () => {
  it("AC1: students get 403 on POST and GET, with no LLM call", async () => {
    state.role = "student";
    expect((await post(valid)).status).toBe(403);
    expect((await GET(new Request(`http://x/api/tests/draft?group_id=${GROUP}`))).status).toBe(403);
    expect(completeJsonMock).not.toHaveBeenCalled();
  });

  it("AC1: a teacher of another group gets 403", async () => {
    state.groupTeacher = "99999999-9999-4999-8999-999999999999";
    expect((await post(valid)).status).toBe(403);
    expect(completeJsonMock).not.toHaveBeenCalled();
  });

  it("400 on bad input: count over 20, request over 500 characters, no material and no topic, unknown field", async () => {
    for (const body of [{ ...valid, count: 21 }, { ...valid, request: "x".repeat(501) }, { group_id: GROUP, count: 3 }, { ...valid, extra: 1 }]) {
      expect((await post(body)).status).toBe(400);
    }
  });

  it("AC2 + AC4: returns validated drafts with chunk ids and titles and writes nothing", async () => {
    const res = await post({ ...valid, count: 1 });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.dropped).toBe(1);
    const { explanation, ...fields } = MCQ;
    expect(body.questions).toEqual([{ ...fields, options: ["has", "have"], rubric: explanation, points: 1, source_ids: [CHUNK.id], sources: [{ title: "grammar.md", chunk_index: 1 }] }]);
    expect(state.writes).toEqual([]);
  });

  it("AC3: no AI tier gives 422 NO_AI and no draft", async () => {
    state.ai = false;
    const res = await post(valid);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "NO_AI" });
    expect(completeJsonMock).not.toHaveBeenCalled();
  });

  it("AC3: no chunk gives 422 NO_SOURCE without calling the LLM", async () => {
    state.chunks = [];
    const res = await post(valid);
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "NO_SOURCE" });
    expect(completeJsonMock).not.toHaveBeenCalled();
  });

  it("GET lists the group's materials for the teacher", async () => {
    const res = await GET(new Request(`http://x/api/tests/draft?group_id=${GROUP}`));
    expect(await res.json()).toEqual({ materials: [{ id: MATERIAL, title: "grammar.md" }] });
  });
});
