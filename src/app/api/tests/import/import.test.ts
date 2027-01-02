import { beforeEach, describe, expect, it, vi } from "vitest";

const TEACHER = "11111111-1111-4111-8111-111111111111";
const GROUP = "44444444-4444-4444-8444-444444444444";
const state = { role: "teacher", groupTeacher: TEACHER, ai: true };
const completeJsonMock = vi.fn();
const transcribeMock = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: () => {} }));
vi.mock("@/lib/llm/client", () => ({
  completeJson: (...args: unknown[]) => completeJsonMock(...args),
  transcribe: (...args: unknown[]) => transcribeMock(...args),
  sttModel: () => "whisper",
  MAX_REASONING_REPLY_TOKENS: 3000,
}));
vi.mock("@/lib/llm/stt-budget", () => ({ requireSttBudget: async () => {} }));
vi.mock("@/lib/llm/resolve", () => ({
  withLlm: (_g: unknown, _s: unknown, run: (llm: unknown) => unknown, noAi: () => unknown) => (state.ai ? run({}) : noAi()),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) },
    from: () => {
      const c: Record<string, unknown> = {};
      for (const name of ["select", "eq"]) c[name] = () => c;
      c.single = async () => ({ data: { role: state.role }, error: null });
      c.maybeSingle = async () => ({ data: { id: GROUP, teacher_id: state.groupTeacher, language: "English" }, error: null });
      return c;
    },
  }),
}));

/** A one-page PDF with a real text layer; each piece is [x, y, text]. */
function pdf(pieces: [number, number, string][], name = "test.pdf") {
  const stream = pieces.map(([x, y, text]) => `BT /F1 12 Tf 1 0 0 1 ${x} ${y} Tm (${text.replace(/[()\\]/g, "\\$&")}) Tj ET`).join("\n");
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${stream.length}>>stream\n${stream}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => { const at = body.length; body += `${i + 1} 0 obj${object}endobj\n`; return at; });
  const xref = body.length;
  body += `xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
  return new File([body], name);
}

const { POST } = await import("./route");
const answers = (await import("./answers/route")).POST;
const transcript = (await import("./transcript/route")).POST;
const send = (post: (req: Request) => Promise<Response>, parts: Record<string, string | File>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(parts)) form.append(name, value);
  return post(new Request("http://x/api", { method: "POST", body: form }));
};
const EXERCISE = pdf([[50, 800, "Question 1. She ____ to school."], [50, 780, "A. go"], [150, 780, "B. goes"], [250, 780, "C. gone"], [50, 760, "2. He ____ (be) tall."]]);
const ask = (body: object) => answers(new Request("http://x/api", { method: "POST", body: JSON.stringify(body) }));
const QUESTION = { id: 3, context: "", prompt: "She ____ to school.", options: ["go", "goes"], blanks: 1 };

beforeEach(() => {
  Object.assign(state, { role: "teacher", groupTeacher: TEACHER, ai: true });
  completeJsonMock.mockReset();
  transcribeMock.mockReset().mockResolvedValue({ segments: [{ text: "Hello" }, { text: "Anna" }], durationSeconds: 3 });
});

describe("/api/tests/import (M7-10)", () => {
  it("reads both PDFs, columns included, without calling the AI", async () => {
    const res = await send(POST, { group_id: GROUP, file: EXERCISE, key_file: pdf([[50, 800, "1. B"], [150, 800, "2. is"]]) });
    const body = await res.json();
    expect(res.status, JSON.stringify(body)).toBe(200);
    expect(body.questions).toMatchObject([
      { kind: "mcq", options: ["go", "goes", "gone"], answers: ["goes"] },
      { kind: "gap_fill", prompt: "He ____ (be) tall.", answers: ["is"] },
    ]);
    expect(completeJsonMock).not.toHaveBeenCalled();
  });

  it("refuses non-PDF files, unreadable files and PDFs without text or questions", async () => {
    expect((await send(POST, { group_id: GROUP, file: new File(["x"], "a.docx") })).status).toBe(415);
    for (const file of [new File(["x"], "a.pdf"), pdf([]), pdf([[50, 800, "Hello parents"]])]) {
      expect((await send(POST, { group_id: GROUP, file })).status).toBe(422);
    }
  });

  it("refuses other teachers and students on all three routes, with no AI call", async () => {
    for (const change of [{ groupTeacher: GROUP }, { role: "student" }]) {
      Object.assign(state, { role: "teacher", groupTeacher: TEACHER }, change);
      for (const post of [POST, transcript]) expect((await send(post, { group_id: GROUP, file: EXERCISE })).status).toBe(403);
      expect((await ask({ group_id: GROUP, contexts: {}, questions: [QUESTION] })).status).toBe(403);
    }
    expect(completeJsonMock).not.toHaveBeenCalled();
    expect(transcribeMock).not.toHaveBeenCalled();
  });
});

describe("/api/tests/import/answers", () => {
  it("returns only answers that fit a question that was asked", async () => {
    const gap = { id: 4, context: "", prompt: "(1) ____ (2) ____", options: [], blanks: 2 };
    completeJsonMock.mockResolvedValue({ answers: [{ id: 3, answers: ["B"] }, { id: 4, answers: ["only one"] }, { id: 9, answers: ["x"] }] });
    const res = await ask({ group_id: GROUP, contexts: {}, questions: [QUESTION, gap] });
    expect(await res.json()).toEqual({ answers: [{ id: 3, answers: ["goes"] }] });
  });
  it("asks in batches and keeps the answers of the batches that worked", async () => {
    const many = Array.from({ length: 45 }, (_, id) => ({ ...QUESTION, id }));
    completeJsonMock.mockImplementation(async (_llm, _tier, messages: { content: string }[]) => {
      const { questions } = JSON.parse(messages[1].content) as { questions: { id: number }[] };
      if (questions[0].id === 20) throw new Error("unreadable reply");
      return { answers: questions.map((q) => ({ id: q.id, answers: ["goes"] })) };
    });
    const body = await (await ask({ group_id: GROUP, contexts: {}, questions: many })).json();
    expect(completeJsonMock).toHaveBeenCalledTimes(3);
    expect(body.answers.map((a: { id: number }) => a.id)).toEqual(many.map((q) => q.id).filter((id) => id < 20 || id >= 40));
  });
  it("says so when no AI is available", async () => {
    state.ai = false;
    expect((await ask({ group_id: GROUP, contexts: {}, questions: [QUESTION] })).status).toBe(422);
  });
});

it("/api/tests/import/transcript returns the spoken text", async () => {
  const res = await send(transcript, { group_id: GROUP, file: new File(["x"], "a.mp3") });
  expect(await res.json()).toEqual({ text: "Hello Anna" });
});
