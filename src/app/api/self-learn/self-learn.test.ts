import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";

const uuid = (group: number, n: number) => `${String(group).repeat(8)}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const STUDENT = uuid(1, 1);
const OTHER = uuid(1, 2);
const SET = uuid(2, 1);
const question = (n: number) => uuid(3, n);

type Row = Record<string, unknown>;
type Filter = [field: string, value: unknown];
const state = { locked: false, tables: {} as Record<string, Row[]>, columns: [] as string[], ai: true, charged: 0 };
const llm = vi.fn();

/** Small in-memory PostgREST: eq / in / order / range over plain rows; "exercise_attempts.x" follows attempt_id. */
function from(table: string) {
  const filters: Filter[] = [];
  let window: [number, number] = [0, 999];
  const value = (row: Row, field: string) => {
    const [parent, column] = field.split(".");
    if (!column) return row[field];
    return state.tables[parent]?.find((p) => p.id === row.attempt_id)?.[column];
  };
  const rows = () =>
    (state.tables[table] ?? [])
      .filter((row) => filters.every(([f, v]) => (Array.isArray(v) ? v.includes(value(row, f)) : value(row, f) === v)))
      .slice(window[0], window[1] + 1);
  const c: Record<string, unknown> = {
    then: (resolve: (v: unknown) => void) => resolve({ data: rows(), error: null }),
    select: (columns: string) => { state.columns.push(columns); return c; },
    order: () => c,
    limit: () => c,
    range: (a: number, b: number) => { window = [a, b]; return c; },
    insert: (input: Row | Row[]) => {
      const added = [input].flat().map((row, i) => ({ id: uuid(4, (state.tables[table]?.length ?? 0) + i + 1), created_at: "2026-12-22T00:00:00Z", ...row }));
      state.tables[table] = [...(state.tables[table] ?? []), ...added];
      const done: Record<string, unknown> = { then: (resolve: (v: unknown) => void) => resolve({ data: added, error: null }) };
      done.select = () => done;
      done.single = async () => ({ data: added[0], error: null });
      return done;
    },
  };
  c.upsert = c.insert;
  for (const name of ["eq", "in"]) c[name] = (f: string, v: unknown) => { filters.push([f, v]); return c; };
  for (const name of ["single", "maybeSingle"]) c[name] = async () => ({ data: rows()[0] ?? null, error: null });
  return c;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/llm/client", () => ({ completeJson: (...args: unknown[]) => llm(...args) }));
vi.mock("@/lib/llm/resolve", () => ({
  withLlm: (_policy: unknown, run: (c: unknown) => unknown, noAi: () => unknown) => { state.charged += 1; return state.ai ? run({}) : noAi(); },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: STUDENT } }, error: null }) },
    from,
    rpc: async () => ({ data: state.locked, error: null }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from,
    rpc: async (_name: string, { p_question_ids }: { p_question_ids: string[] }) => ({
      data: p_question_ids.map((question_id) => ({
        question_id, version: 1, accepted_answers: ["a"], normalizer_profile: "exact", static_explanation_vi: "vì a", distractor_notes_vi: {},
      })),
      error: null,
    }),
  }),
}));

const exercises = await import("./exercises/route");
const attempts = await import("./attempts/route");
const translate = await import("./translate/route");

type Exam = { questions: { id: string; options: string[] }[]; pool_size: number; unseen_left: number };
const open = (query = "") => exercises.GET(new Request(`http://x/api/self-learn/exercises?set_id=${SET}${query}`));
const submit = (ids: string[]) =>
  attempts.POST(new Request("http://x/api/self-learn/attempts", {
    method: "POST",
    body: JSON.stringify({ exercise_set_id: SET, responses: ids.map((question_id, i) => ({ question_id, answer: i === 0 ? "a" : "" })) }),
  }));
const ids = (exam: Exam) => exam.questions.map((q) => q.id);

beforeEach(() => {
  resetRateLimits();
  llm.mockReset().mockResolvedValue({ meaning_vi: "(danh từ) cây cầu" });
  state.ai = true;
  state.charged = 0;
  state.locked = false;
  state.columns = [];
  state.tables = {
    profiles: [{ id: STUDENT, role: "student" }],
    exercise_sets: [{ id: SET, domain: "self_learning", status: "verified", mode: "practice" }],
    questions: Array.from({ length: 40 }, (_, n) => ({
      id: question(n), exercise_set_id: SET, domain: "self_learning", status: "verified", question_type: "mcq", points: 1, version: 1, passage: null, options: ["a", "b", "c"],
    })),
    exercise_attempts: [],
    exercise_responses: [],
  };
});

describe("self-learn exam draw (S2-06)", () => {
  it("AC2, AC6: two exams in a row share no question and each is scored out of 20", async () => {
    const first = (await (await open()).json()) as Exam;
    expect(first).toMatchObject({ pool_size: 40, unseen_left: 20 });
    expect(await (await submit(ids(first))).json()).toMatchObject({ total_count: 20, correct_count: 1, score: 5 });

    const second = (await (await open()).json()) as Exam;
    expect(second.questions).toHaveLength(20);
    expect(second.unseen_left).toBe(0);
    expect(ids(second).filter((id) => ids(first).includes(id))).toEqual([]);
  });

  it("AC6: refuses a question of another set, a hidden one and a repeated one", async () => {
    state.tables.questions[1].status = "draft";
    for (const list of [[question(0), uuid(9, 9)], [question(0), question(1)], [question(0), question(0)]]) {
      expect((await submit(list)).status).toBe(400);
    }
    expect(state.tables.exercise_attempts).toEqual([]);
  });

  it("retry gives the questions of the own attempt again", async () => {
    const exam = (await (await open()).json()) as Exam;
    const { attempt_id } = (await (await submit(ids(exam))).json()) as { attempt_id: string };
    const again = (await (await open(`&retry=${attempt_id}`)).json()) as Exam;
    expect(ids(again).sort()).toEqual(ids(exam).sort());
  });

  it("AC7: retry with another student's attempt is a 404", async () => {
    const attempt = uuid(5, 1);
    state.tables.exercise_attempts = [{ id: attempt, exercise_set_id: SET, student_id: OTHER, domain: "self_learning" }];
    state.tables.exercise_responses = [{ attempt_id: attempt, question_id: question(0), student_id: OTHER, domain: "self_learning", created_at: "2026-12-21T00:00:00Z" }];
    expect((await open(`&retry=${attempt}`)).status).toBe(404);
  });

  it("AC5: asks for no answer or explanation, and both routes are closed during an exam", async () => {
    await open();
    expect(state.columns.join()).not.toMatch(/answer|explanation|distractor/);
    state.locked = true;
    expect((await open()).status).toBe(423);
    expect((await submit([question(0)])).status).toBe(423);
  });
});

describe("POST /api/self-learn/translate (S2-08)", () => {
  const ask = (text: string, question_id = question(0)) =>
    translate.POST(new Request("http://x/api/self-learn/translate", { method: "POST", body: JSON.stringify({ question_id, text }) }));

  beforeEach(() => {
    Object.assign(state.tables.questions[0], { language: "en-US", passage: "Walk over the old\nbridge.", prompt_target: "Where is ___?" });
    state.tables.knowledge_items = [
      { domain: "self_learning", status: "verified", kind: "vocab", language: "en-US", title_target: "walk", title_vi: "walk (verb) — đi bộ" },
      { domain: "self_learning", status: "verified", kind: "vocab", language: "en-US", title_target: "old", title_vi: "Từ vựng A1: old (adjective)" },
    ];
    state.tables.translation_cache = [];
  });

  it("AC1, AC2: vocabulary, then the saved translation, then AI once for everybody", async () => {
    expect(await (await ask("Walk")).json()).toEqual({ meaning: "đi bộ", source: "vocab" });
    expect(state.charged).toBe(0);

    expect(await (await ask("old  bridge")).json()).toEqual({ meaning: "(danh từ) cây cầu", source: "ai" });
    expect(state.tables.translation_cache).toMatchObject([{ language: "en-US", source_text: "old bridge", meaning_vi: "(danh từ) cây cầu" }]);
    expect(JSON.stringify(state.tables.translation_cache)).not.toContain(STUDENT);

    expect(await (await ask("old bridge")).json()).toEqual({ meaning: "(danh từ) cây cầu", source: "saved" });
    expect(llm).toHaveBeenCalledTimes(1);
    expect(state.charged).toBe(1);

    // A vocabulary entry without a Vietnamese meaning is no translation.
    expect(await (await ask("old")).json()).toMatchObject({ source: "ai" });
  });

  it("shows but never shares a reply that is not Vietnamese", async () => {
    llm.mockResolvedValue({ meaning_vi: "a structure over water" });
    expect(await (await ask("bridge")).json()).toEqual({ meaning: "a structure over water", source: "ai" });
    expect(state.tables.translation_cache).toEqual([]);
  });

  it("keeps a reply that filled in the blank out of the cache", async () => {
    llm.mockResolvedValue({ meaning_vi: "Thư viện ở đâu?" });
    expect(await (await ask("Where is ___?")).json()).toMatchObject({ source: "ai" });
    expect(state.tables.translation_cache).toEqual([]);
  });

  it("AC3: 400 outside the question or too long, 404 for a hidden question, 423 in an exam, all without AI", async () => {
    state.tables.questions[1].status = "draft";
    expect((await ask("my private diary")).status).toBe(400);
    expect((await ask("  ")).status).toBe(400);
    expect((await ask("a".repeat(301))).status).toBe(400);
    expect((await ask("old", question(1))).status).toBe(404);
    state.locked = true;
    expect((await ask("old")).status).toBe(423);
    expect(state.charged).toBe(0);
  });

  it("AC3: a mock test opens translation only after that question was submitted", async () => {
    state.tables.exercise_sets[0].mode = "mock_test";
    state.tables.exercise_responses = [{ question_id: question(0), student_id: OTHER }];
    expect((await ask("bridge")).status).toBe(403);
    await submit([question(0)]);
    expect((await ask("bridge")).status).toBe(200);
  });

  it("AC5: says so when no AI is left", async () => {
    state.ai = false;
    expect(await (await ask("bridge")).json()).toEqual({ meaning: null, source: "no_ai" });
  });
});
