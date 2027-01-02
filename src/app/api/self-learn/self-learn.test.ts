import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";

const uuid = (group: number, n: number) => `${String(group).repeat(8)}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const STUDENT = uuid(1, 1);
const OTHER = uuid(1, 2);
const SET = uuid(2, 1);
const question = (n: number) => uuid(3, n);

type Row = Record<string, unknown>;
type Filter = [field: string, value: unknown];
const state = { locked: false, tables: {} as Record<string, Row[]>, columns: [] as string[], ai: true, charged: 0, saves: [] as Row[], saveError: null as { code: string; message: string } | null };
const llm = vi.fn();

/** Small in-memory PostgREST: eq / in / order / range / limit over plain rows; "questions.x" and "exercise_sets.x" follow the foreign key. */
function from(table: string) {
  const filters: Filter[] = [];
  let window: [number, number] = [0, 999];
  const value = (row: Row, field: string) => {
    const [parent, column] = field.split(".");
    if (!column) return row[field];
    return state.tables[parent]?.find((p) => p.id === row[parent === "questions" ? "question_id" : "exercise_set_id"])?.[column];
  };
  const sort: [field: string, up: boolean][] = [];
  let embed = false;
  let embedSet = false;
  const rows = () =>
    (state.tables[table] ?? [])
      .filter((row) => filters.every(([f, v]) => (Array.isArray(v) ? v.includes(value(row, f)) : value(row, f) === v)))
      .sort((a, b) => {
        for (const [f, up] of sort) if (a[f] !== b[f]) return String(a[f]) < String(b[f]) === up ? -1 : 1;
        return 0;
      })
      .slice(window[0], window[1] + 1)
      .map((row) => ({
        ...row,
        ...(embed && { questions: state.tables.questions.find((q) => q.id === row.question_id) }),
        ...(embedSet && { exercise_sets: state.tables.exercise_sets.find((s) => s.id === row.exercise_set_id) }),
      }));
  const c: Record<string, unknown> = {
    then: (resolve: (v: unknown) => void) => resolve({ data: rows(), error: null }),
    select: (columns: string) => { state.columns.push(columns); embed = columns.includes("questions!inner("); embedSet = columns.includes("exercise_sets!inner("); return c; },
    order: (f: string, opts?: { ascending?: boolean }) => { sort.push([f, opts?.ascending ?? true]); return c; },
    limit: (n: number) => { window = [0, n - 1]; return c; },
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
    rpc: async (name: string, args: Row) => {
      if (name === "save_self_learn_attempt") {
        state.saves.push(args);
        if (state.saveError) return { data: null, error: state.saveError };
        const id = uuid(4, state.tables.exercise_attempts.length + 1);
        const own = { student_id: args.p_student_id, domain: "self_learning", created_at: "2026-12-22T00:00:00Z" };
        state.tables.exercise_attempts.push({ id, exercise_set_id: args.p_exercise_set_id, ...own });
        state.tables.exercise_responses.push(...(args.p_responses as Row[]).map((r) => ({ attempt_id: id, ...own, ...r })));
        return { data: id, error: null };
      }
      return {
        data: (args.p_question_ids as string[]).map((question_id) => ({
          question_id, version: 1, accepted_answers: ["a"], normalizer_profile: "exact", static_explanation_vi: "vì a", distractor_notes_vi: {},
        })),
        error: null,
      };
    },
  }),
}));

const exercises = await import("./exercises/route");
const attempts = await import("./attempts/route");
const translate = await import("./translate/route");
const feedback = await import("./feedback/route");
const askRoute = await import("./ask/route");
const practice = await import("./practice/route");
const vocab = await import("./vocab/route");

type Exam = { questions: { id: string; options: string[] }[]; unseen_left: number | null };
const LESSON = uuid(7, 1);
const WORD = uuid(7, 2);
const draw = (query: Record<string, string>) => exercises.GET(new Request(`http://x/api/self-learn/exercises?${new URLSearchParams(query)}`));
const GRAMMAR = { language: "en-US", track: "grammar" };
const VOCAB = { language: "en-US", track: "vocab" };
const open = () => draw({ ...GRAMMAR, item_id: LESSON });
const load = async (query: Record<string, string>) =>
  (await (await practice.GET(new Request(`http://x/api/self-learn/practice?${new URLSearchParams(query)}`))).json()) as { items: Row[]; unlinked: Row; mistakes: number };
const submit = (ids: string[]) =>
  attempts.POST(new Request("http://x/api/self-learn/attempts", {
    method: "POST",
    body: JSON.stringify({ responses: ids.map((question_id, i) => ({ question_id, answer: i === 0 ? "a" : "" })) }),
  }));
const ids = (exam: Exam) => exam.questions.map((q) => q.id);

beforeEach(() => {
  resetRateLimits();
  llm.mockReset().mockResolvedValue({ meaning_vi: "(danh từ) cây cầu" });
  state.ai = true;
  state.charged = 0;
  state.saves = [];
  state.saveError = null;
  state.locked = false;
  state.columns = [];
  state.tables = {
    profiles: [{ id: STUDENT, role: "student" }],
    exercise_sets: [{ id: SET, domain: "self_learning", status: "verified", mode: "practice", skill: "grammar" }],
    knowledge_items: [
      { id: LESSON, language: "en-US", kind: "grammar", collection: "", topic: "Tenses", display_level: "A1", domain: "self_learning", status: "verified" },
      { id: WORD, language: "en-US", kind: "vocab", collection: "TOEIC", topic: "Office", display_level: "A1", domain: "self_learning", status: "verified" },
    ],
    vocab_memory: [],
    questions: Array.from({ length: 40 }, (_, n) => ({
      id: question(n), exercise_set_id: SET, knowledge_item_id: LESSON, language: "en-US", display_level: "A1", domain: "self_learning", status: "verified", question_type: "mcq", points: 1, version: 1, passage: null, options: ["a", "b", "c"],
    })),
    exercise_attempts: [],
    exercise_responses: [],
  };
});

describe("self-learn exam draw (S2-06)", () => {
  it("AC2, AC6: two exams in a row share no question and each is scored out of 20", async () => {
    const first = (await (await open()).json()) as Exam;
    expect(first).toMatchObject({ unseen_left: 20 });
    expect(await (await submit(ids(first))).json()).toMatchObject({ total_count: 20, correct_count: 1, score: 5 });

    const second = (await (await open()).json()) as Exam;
    expect(second.questions).toHaveLength(20);
    expect(second.unseen_left).toBe(0);
    expect(ids(second).filter((id) => ids(first).includes(id))).toEqual([]);
  });

  it("AC6: refuses an unknown question, a hidden one and a repeated one", async () => {
    state.tables.questions[1].status = "draft";
    for (const list of [[question(0), uuid(9, 9)], [question(0), question(1)], [question(0), question(0)]]) {
      expect((await submit(list)).status).toBe(400);
    }
    expect(state.tables.exercise_attempts).toEqual([]);
  });

  it("retry gives the questions of the own attempt again", async () => {
    const exam = (await (await open()).json()) as Exam;
    const { attempt_id } = (await (await submit(ids(exam))).json()) as { attempt_id: string };
    const again = (await (await draw({ retry: attempt_id })).json()) as Exam;
    expect(ids(again).sort()).toEqual(ids(exam).sort());
  });

  it("AC7: retry with another student's attempt is a 404", async () => {
    const attempt = uuid(5, 1);
    state.tables.exercise_attempts = [{ id: attempt, exercise_set_id: SET, student_id: OTHER, domain: "self_learning" }];
    state.tables.exercise_responses = [{ attempt_id: attempt, question_id: question(0), student_id: OTHER, domain: "self_learning", created_at: "2026-12-21T00:00:00Z" }];
    expect((await draw({ retry: attempt })).status).toBe(404);
  });

  it("AC5: asks for no answer or explanation, and both routes are closed during an exam", async () => {
    await open();
    expect(state.columns.join()).not.toMatch(/answer|explanation|distractor/);
    state.locked = true;
    expect((await open()).status).toBe(423);
    expect((await submit([question(0)])).status).toBe(423);
  });
});

describe("self-learn attempts (AUD-04)", () => {
  it("saves attempt and responses in one RPC call", async () => {
    expect((await submit([question(0), question(1)])).status).toBe(200);
    expect(state.saves).toHaveLength(1);
    expect(state.saves[0]).toMatchObject({ p_student_id: STUDENT, p_exercise_set_id: null, p_score: 50, p_correct_count: 1, p_total_count: 2 });
    expect(state.tables.exercise_responses).toMatchObject([
      { question_id: question(0), student_id: STUDENT, submitted_answer: "a", grade_status: "correct", score_ratio: 1, graded_snapshot: { accepted_answers: ["a"] } },
      { question_id: question(1), student_id: STUDENT, submitted_answer: "", grade_status: "incorrect", score_ratio: 0 },
    ]);
  });

  it("answers 429 after 10 submissions in a minute and saves nothing more", async () => {
    for (let i = 0; i < 10; i++) expect((await submit([question(0)])).status).toBe(200);
    expect((await submit([question(0)])).status).toBe(429);
    expect(state.saves).toHaveLength(10);
  });

  it("reports a failed save instead of a score", async () => {
    state.saveError = { code: "XX000", message: "boom" };
    const res = await submit([question(0)]);
    expect(res.status).toBe(500);
    expect(await res.json()).not.toHaveProperty("score");
  });

  describe("mistakes", () => {
    /** One wrong answer to question n, `age` minutes old. */
    const wrong = (n: number, age: number, row: Row = {}) => ({
      id: uuid(6, age), question_id: question(n), student_id: STUDENT, domain: "self_learning", grade_status: "incorrect",
      created_at: new Date(Date.UTC(2026, 11, 22) - age * 60_000).toISOString(), ...row,
    });
    const get = async (language = "en-US", track = "grammar") =>
      ((await (await attempts.GET(new Request(`http://x/api/self-learn/attempts?mistakes=1&language=${language}&track=${track}`))).json()) as { mistakes: Row[] }).mistakes;
    const asked = (mistakes: Row[]) => mistakes.map((m) => m.question_id);

    beforeEach(() => {
      state.tables.questions.forEach((q, i) => { if (i >= 38) Object.assign(q, { language: "zh-CN", knowledge_item_id: null }); });
    });

    it("finds one language behind more than 40 newer mistakes of another", async () => {
      state.tables.exercise_responses = [...Array.from({ length: 60 }, (_, i) => wrong(i % 38, i)), wrong(39, 60)];
      const zh = await get("zh-CN");
      expect(zh).toMatchObject([{ question_id: question(39), question: { id: question(39), language: "zh-CN" } }]);
      expect(zh[0]).not.toHaveProperty("questions");
      expect(await get("en-US")).toHaveLength(38);
    });

    it("keeps the newest mistake per question, newest first, and counts 40 questions rather than 40 answers", async () => {
      // Question 0 was missed 50 times, then 41 other questions once each; rows arrive in no useful order.
      state.tables.questions.forEach((q) => Object.assign(q, { language: "en-US", knowledge_item_id: LESSON }));
      state.tables.questions.push(...[40, 41].map((n) => ({ ...state.tables.questions[0], id: question(n) })));
      state.tables.exercise_responses = [...Array.from({ length: 41 }, (_, i) => wrong(i + 1, 100 + i)), ...Array.from({ length: 50 }, (_, i) => wrong(0, 49 - i))];
      const all = await get();
      expect(asked(all)).toEqual(Array.from({ length: 40 }, (_, i) => question(i)));
      expect(all[0].id).toBe(uuid(6, 0));
    });

    it("drops a mistake once the question is answered right, and brings it back when it is missed again", async () => {
      const right = { grade_status: "correct" };
      state.tables.exercise_responses = [wrong(1, 30), wrong(1, 20, right), wrong(2, 31), wrong(2, 21, right), wrong(2, 11), wrong(3, 5)];
      expect(asked(await get("en-US"))).toEqual([question(3), question(2)]);
    });

    it("leaves out correct answers, other students and questions that are no longer verified", async () => {
      state.tables.questions[1].status = "archived";
      state.tables.exercise_responses = [wrong(1, 1), wrong(2, 2, { grade_status: "correct" }), wrong(3, 3, { student_id: OTHER }), wrong(4, 4, { grade_status: "partially_correct" })];
      expect(asked(await get("en-US"))).toEqual([question(4)]);
    });
  });
});

describe("grammar and vocabulary are separate (S2-15)", () => {
  const card = (item_id: string, remembered: boolean) =>
    vocab.POST(new Request("http://x/api/self-learn/vocab", { method: "POST", body: JSON.stringify({ item_id, remembered }) }));

  beforeEach(() => {
    const [first] = state.tables.questions;
    state.tables.exercise_sets.push({ id: uuid(2, 2), status: "verified", skill: "vocab" }, { id: uuid(2, 3), status: "verified", skill: "listening" });
    state.tables.questions = [
      { ...first, id: question(1) },
      { ...first, id: question(2), knowledge_item_id: WORD },
      { ...first, id: question(3), knowledge_item_id: null, exercise_set_id: uuid(2, 2) },
      { ...first, id: question(4), knowledge_item_id: null, exercise_set_id: uuid(2, 3) },
    ];
  });

  it("puts a question in the part of its note, else of its set, and leaves listening out", async () => {
    expect(await load(GRAMMAR)).toMatchObject({ items: [{ id: LESSON, questions: 1, stage: "new", due: false }], unlinked: {}, mistakes: 0 });
    expect(await load(VOCAB)).toMatchObject({ items: [{ id: WORD, questions: 1 }], unlinked: { A1: 1 } });
    const deck = { ...VOCAB, level: "A1", collection: "TOEIC", topic: "Office" };
    expect(ids((await (await draw(deck)).json()) as Exam)).toEqual([question(2)]);
    expect((await draw({ ...deck, topic: "Nothing" })).status).toBe(404);
  });

  it("a wrong word changes the vocabulary review only", async () => {
    state.tables.exercise_responses = [{ id: uuid(6, 1), attempt_id: uuid(4, 1), question_id: question(2), student_id: STUDENT, domain: "self_learning", grade_status: "incorrect", score_ratio: 0, created_at: "2026-12-20T00:00:00Z" }];
    expect(await load(VOCAB)).toMatchObject({ mistakes: 1, items: [{ stage: "weak", due: true }] });
    expect(await load(GRAMMAR)).toMatchObject({ mistakes: 0, items: [{ stage: "new" }] });
    expect(ids((await (await draw({ ...VOCAB, review: "mistakes" })).json()) as Exam)).toEqual([question(2)]);
    expect(ids((await (await draw({ ...GRAMMAR, review: "due" })).json()) as Exam)).toEqual([]);
  });

  it("a review takes the mistakes that waited longest and keeps places for due questions", async () => {
    const [first] = state.tables.questions;
    state.tables.questions = Array.from({ length: 38 }, (_, i) => ({ ...first, id: question(i) }));
    // Question 0 was missed last, question 29 first; 30 to 37 were right, in the same lesson, which is weak and so due.
    state.tables.exercise_responses = state.tables.questions.map((q, i) => ({
      id: uuid(6, i), attempt_id: uuid(4, 1), question_id: q.id, student_id: STUDENT, domain: "self_learning",
      grade_status: i < 30 ? "incorrect" : "correct", score_ratio: i < 30 ? 0 : 1, created_at: new Date(Date.UTC(2026, 11, 20) - i * 60_000).toISOString(),
    }));
    const numbers = async (review: string) => ids((await (await draw({ ...GRAMMAR, review })).json()) as Exam).map((id) => state.tables.questions.findIndex((q) => q.id === id)).sort((a, b) => a - b);
    expect(await numbers("mistakes")).toEqual(Array.from({ length: 20 }, (_, i) => i + 10));
    const due = await numbers("due");
    expect(due.filter((n) => n < 30)).toEqual(Array.from({ length: 15 }, (_, i) => i + 15));
    expect(due.filter((n) => n >= 30)).toHaveLength(5);
  });

  it("leaves out a grammar lesson that has no question yet, but keeps such a word: it has a card", async () => {
    state.tables.questions = [];
    expect(await load(GRAMMAR)).toMatchObject({ items: [] });
    expect(await load(VOCAB)).toMatchObject({ items: [{ id: WORD, questions: 0 }] });
  });

  it("saves a card for the signed-in student, refuses a grammar lesson and closes during an exam", async () => {
    expect((await card(WORD, true)).status).toBe(200);
    expect(state.tables.vocab_memory).toMatchObject([{ student_id: STUDENT, knowledge_item_id: WORD, box: 1 }]);
    expect((await card(LESSON, true)).status).toBe(404);
    state.locked = true;
    expect((await card(WORD, true)).status).toBe(423);
    expect(state.tables.vocab_memory).toHaveLength(1);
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

describe("POST /api/self-learn/feedback (S2-13)", () => {
  const ATTEMPT = uuid(4, 1);
  const ask = (question_id = question(0)) =>
    feedback.POST(new Request("http://x/api/self-learn/feedback", { method: "POST", body: JSON.stringify({ attempt_id: ATTEMPT, question_id }) }));

  beforeEach(() => {
    Object.assign(state.tables.questions[0], { question_type: "open_response", language: "en-US", display_level: "A1", prompt_vi: "Viết tin nhắn.", prompt_target: "", audio_url: null });
    const saved = { attempt_id: ATTEMPT, student_id: STUDENT, domain: "self_learning" };
    state.tables.exercise_responses = [
      { ...saved, question_id: question(0), submitted_answer: "Hi Nam, I will be late." },
      { ...saved, question_id: question(1), submitted_answer: "a" },
    ];
    llm.mockResolvedValue({ feedback: "Good start.", feedback_vi: "Mở đầu tốt." });
  });

  it("comments on the saved answer", async () => {
    expect(await (await ask()).json()).toEqual({ feedback: "Good start.", feedback_vi: "Mở đầu tốt.", no_ai: false });
    expect(JSON.stringify(llm.mock.calls[0])).toContain("Hi Nam, I will be late.");
  });

  it("calls no AI for another student's answer, a graded question, a blank answer or during an exam", async () => {
    expect((await ask(question(1))).status).toBe(404);
    state.tables.exercise_responses[0].submitted_answer = "  ";
    expect((await ask()).status).toBe(400);
    state.tables.exercise_responses[0].student_id = OTHER;
    expect((await ask()).status).toBe(404);
    state.locked = true;
    expect((await ask()).status).toBe(423);
    expect(state.charged).toBe(0);
  });

  it("says so when no AI is left", async () => {
    state.ai = false;
    expect(await (await ask()).json()).toMatchObject({ feedback_vi: null, no_ai: true });
  });
});

describe("POST /api/self-learn/ask about a graded question", () => {
  const ATTEMPT = uuid(4, 1);
  const ask = (extra: Row = { attempt_id: ATTEMPT, question_id: question(0) }) =>
    askRoute.POST(new Request("http://x/api/self-learn/ask", { method: "POST", body: JSON.stringify({ language: "en-US", question: "Vì sao câu này sai?", ...extra }) }));

  beforeEach(() => {
    Object.assign(state.tables.questions[0], { prompt_vi: "Chọn từ đúng.", prompt_target: "She ___ home." });
    state.tables.exercise_responses = [{
      attempt_id: ATTEMPT, student_id: STUDENT, domain: "self_learning", question_id: question(0), submitted_answer: "go",
      graded_snapshot: { accepted_answers: ["goes"], static_explanation_vi: "She đi với goes." },
    }];
    llm.mockResolvedValue({ answer: "Chủ ngữ she.", follow_up: "", used_slugs: ["exercise"] });
  });

  it("gives the model the question, the student's answer and the reviewed explanation", async () => {
    expect(await (await ask()).json()).toMatchObject({ type: "answer", answer: "Chủ ngữ she." });
    const sent = JSON.stringify(llm.mock.calls[0]);
    for (const part of ["She ___ home.", "go", "She đi với goes."]) expect(sent).toContain(part);
  });

  it("falls back to the reviewed explanation without AI or without a named source", async () => {
    llm.mockResolvedValue({ answer: "tự nghĩ", follow_up: "", used_slugs: [] });
    expect(await (await ask()).json()).toMatchObject({ type: "no_ai", answer: "She đi với goes." });
    state.ai = false;
    expect(await (await ask()).json()).toMatchObject({ type: "no_ai", answer: "She đi với goes." });
  });

  it("refuses another student's attempt and half a reference", async () => {
    expect((await ask({ attempt_id: ATTEMPT })).status).toBe(400);
    state.tables.exercise_responses[0].student_id = OTHER;
    expect((await ask()).status).toBe(404);
    expect(state.charged).toBe(0);
  });
});
