import { beforeEach, describe, expect, it, vi } from "vitest";

const TEACHER = "11111111-1111-4111-8111-111111111111";
const OTHER_TEACHER = "22222222-2222-4222-8222-222222222222";
const GROUP = "44444444-4444-4444-8444-444444444444";
const MATERIAL = "88888888-8888-4888-8888-888888888888";

const CHUNK = {
  id: "55555555-5555-4555-8555-555555555555",
  chunk_index: 1,
  content: "Ancient artisans made glass vessels in Mesopotamia.",
  page: 1,
};

const state = {
  role: "teacher" as "teacher" | "student",
  groupTeacher: TEACHER,
  material: { id: MATERIAL, title: "Glass" } as { id: string; title: string } | null,
  chunks: [CHUNK],
  ai: true,
  existing: null as { id: string; kind: "questions" | "keywords"; status: "draft" | "published"; items: unknown[]; answers: Record<string, string>; updated_at: string } | null,
  upserted: null as Record<string, unknown> | null,
  deleted: false,
};

const completeJsonMock = vi.fn();
const withLlmMock = vi.fn((_g: unknown, _u: unknown, run: (llm: unknown) => unknown, noAi: () => unknown) => (state.ai ? run({}) : noAi()));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: () => {} }));
vi.mock("@/lib/llm/client", () => ({ completeJson: (...args: unknown[]) => completeJsonMock(...args) }));
vi.mock("@/lib/llm/resolve", () => ({ withLlm: (...args: Parameters<typeof withLlmMock>) => withLlmMock(...args) }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) },
    from: (table: string) => {
      const c: Record<string, unknown> = {};
      for (const name of ["select", "eq", "order", "range"]) c[name] = () => c;
      c.single = async () => ({ data: { role: state.role }, error: null });
      c.maybeSingle = async () => {
        if (table === "groups") return { data: { id: GROUP, teacher_id: state.groupTeacher, language: "English" }, error: null };
        if (table === "materials") return { data: state.material, error: null };
        return { data: null, error: null };
      };
      c.then = (resolve: (v: unknown) => void) => resolve({ data: table === "material_chunks" ? state.chunks : [], error: null });
      return c;
    },
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => {
      const c: Record<string, unknown> = {};
      for (const name of ["select", "eq"]) c[name] = () => c;
      c.upsert = (payload: Record<string, unknown>) => {
        state.upserted = payload;
        return c;
      };
      c.delete = () => {
        state.deleted = true;
        return c;
      };
      c.single = async () => ({
        data: {
          id: "set-1",
          kind: state.upserted?.kind ?? "questions",
          status: state.upserted?.status ?? "draft",
          items: state.upserted?.items ?? [],
          answers: state.upserted?.answers ?? {},
          updated_at: "2026-12-21T00:00:00Z",
        },
        error: null,
      });
      c.maybeSingle = async () => ({ data: state.existing, error: null });
      c.then = (resolve: (v: unknown) => void) => resolve({ data: state.existing ? [state.existing] : [], error: null });
      return c;
    },
  }),
}));

const { GET, POST, PUT, DELETE } = await import("./route");
const post = (body: unknown) => POST(new Request("http://x/api/practice-sets", { method: "POST", body: JSON.stringify(body) }));
const put = (body: unknown) => PUT(new Request("http://x/api/practice-sets", { method: "PUT", body: JSON.stringify(body) }));
const del = (body: unknown) => DELETE(new Request("http://x/api/practice-sets", { method: "DELETE", body: JSON.stringify(body) }));

beforeEach(() => {
  state.role = "teacher";
  state.groupTeacher = TEACHER;
  state.material = { id: MATERIAL, title: "Glass" };
  state.chunks = [CHUNK];
  state.ai = true;
  state.existing = null;
  state.upserted = null;
  state.deleted = false;
  completeJsonMock.mockReset();
  withLlmMock.mockClear();
});

describe("/api/practice-sets (M9-03 B)", () => {
  it("AC10: students and other-class teachers get 403 on every method without calling LLM", async () => {
    state.role = "student";
    expect((await GET(new Request(`http://x/api/practice-sets?group_id=${GROUP}&material_id=${MATERIAL}`))).status).toBe(403);
    expect((await post({ group_id: GROUP, material_id: MATERIAL, kind: "questions", part: 0 })).status).toBe(403);
    expect((await put({ group_id: GROUP, material_id: MATERIAL, kind: "keywords", status: "draft", items: [] })).status).toBe(403);
    expect((await del({ group_id: GROUP, material_id: MATERIAL, kind: "questions" })).status).toBe(403);

    state.role = "teacher";
    state.groupTeacher = OTHER_TEACHER;
    expect((await post({ group_id: GROUP, material_id: MATERIAL, kind: "questions", part: 0 })).status).toBe(403);
    expect(withLlmMock).not.toHaveBeenCalled();
  });

  it("AC13 + AC14: POST appends new grounded items to existing draft without overwriting teacher edits", async () => {
    state.existing = {
      id: "set-1",
      kind: "questions",
      status: "published",
      items: [{ id: "q1", question_type: "short_answer", prompt: "Teacher edited Q", options: [], chunk_index: 1 }],
      answers: { q1: "edited" },
      updated_at: "2026-12-20T00:00:00Z",
    };
    completeJsonMock.mockResolvedValue({
      questions: [
        { question_type: "short_answer", prompt: "Where?", options: [], correct_answer: "Mesopotamia", rubric: "", source_ids: ["S1"] },
        { question_type: "short_answer", prompt: "Bad source", options: [], correct_answer: "X", rubric: "", source_ids: ["S9"] },
      ],
    });
    const res = await post({ group_id: GROUP, material_id: MATERIAL, kind: "questions", part: 0 });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.added).toBe(1);
    expect(body.dropped).toBe(1);
    // Reverts to draft for review, keeps teacher's q1 intact, appends q2.
    expect(state.upserted?.status).toBe("draft");
    expect(state.upserted?.items).toHaveLength(2);
    expect((state.upserted?.items as { id: string; prompt: string }[])[0].prompt).toBe("Teacher edited Q");
    expect(state.upserted?.answers).toEqual({ q1: "edited", q2: "Mesopotamia" });
  });

  it("AC14: returns 409 SET_FULL without calling LLM when set is at capacity", async () => {
    state.existing = {
      id: "set-1",
      kind: "questions",
      status: "draft",
      items: Array.from({ length: 20 }, (_, i) => ({ id: `q${i + 1}`, question_type: "short_answer", prompt: "P", options: [], chunk_index: 1 })),
      answers: {},
      updated_at: "2026-12-20T00:00:00Z",
    };
    const res = await post({ group_id: GROUP, material_id: MATERIAL, kind: "questions", part: 0 });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "SET_FULL" });
    expect(withLlmMock).not.toHaveBeenCalled();
  });

  it("returns 422 NO_AI when no AI tier is available, and 422 DRAFT_EMPTY when no keyword matches source", async () => {
    state.ai = false;
    const noAi = await post({ group_id: GROUP, material_id: MATERIAL, kind: "keywords", part: 0 });
    expect(noAi.status).toBe(422);
    expect(await noAi.json()).toMatchObject({ code: "NO_AI" });

    state.ai = true;
    completeJsonMock.mockResolvedValue({ keywords: [{ term: "hallucinated", meaning_vi: "ảo", source_id: "S1" }] });
    const empty = await post({ group_id: GROUP, material_id: MATERIAL, kind: "keywords", part: 0 });
    expect(empty.status).toBe(422);
    expect(await empty.json()).toMatchObject({ code: "DRAFT_EMPTY" });
    expect(state.upserted).toBeNull();
  });

  it("PUT validates published non-empty and mcq answer membership, and splits answers from items", async () => {
    expect((await put({ group_id: GROUP, material_id: MATERIAL, kind: "questions", status: "published", items: [] })).status).toBe(400);
    expect((await put({
      group_id: GROUP,
      material_id: MATERIAL,
      kind: "questions",
      status: "draft",
      items: [{ id: "q1", question_type: "mcq", prompt: "Q?", options: ["A", "B"], answer: "C", chunk_index: 1 }],
    })).status).toBe(400);

    const ok = await put({
      group_id: GROUP,
      material_id: MATERIAL,
      kind: "questions",
      status: "published",
      items: [{ id: "q1", question_type: "mcq", prompt: "Q?", options: ["A", "B"], answer: "A", chunk_index: 1 }],
    });
    expect(ok.status).toBe(200);
    expect(state.upserted?.items).toEqual([{ id: "q1", question_type: "mcq", prompt: "Q?", options: ["A", "B"], chunk_index: 1 }]);
    expect(state.upserted?.answers).toEqual({ q1: "A" });
  });
});
