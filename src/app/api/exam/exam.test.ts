import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";

const STUDENT = "22222222-2222-4222-8222-222222222222";
const TEST = "55555555-5555-4555-8555-555555555555";
const SESSION = "66666666-6666-4666-8666-666666666666";
const LISTEN = "77777777-7777-4777-8777-777777777777";
const READ = "88888888-8888-4888-8888-888888888888";
const Q1 = "99999999-9999-4999-8999-999999999991";
const Q2 = "99999999-9999-4999-8999-999999999992";
const Q3 = "99999999-9999-4999-8999-999999999993";

type Result = { data: unknown; error: { code: string; message: string } | null };
const ok = (data: unknown): Result => ({ data, error: null });
const state = {
  role: "student",
  rpc: {} as Record<string, Result>,
  calls: [] as { name: string; args: Record<string, unknown> }[],
  signed: [] as { bucket: string; path: string; expires: number }[],
  lockdown: "off",
  examStatus: null as string | null,
  examDeadline: "",
  consent: [] as { granted: boolean; policy_version: string }[],
};

vi.mock("server-only", () => ({}));
function chain(rows: () => unknown[]) {
  let single = false;
  const c: object = new Proxy({}, {
    get: (_, prop) => {
      if (prop === "then") {
        const data = rows();
        return (resolve: (v: unknown) => void) => resolve({ data: single ? data[0] ?? null : data, error: null });
      }
      if (prop === "single" || prop === "maybeSingle") single = true;
      return () => c;
    },
  });
  return c;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: STUDENT } }, error: null }) },
    from: (table: string) => chain(() => (table === "profiles" ? [{ role: state.role }]
      : table === "tests" ? [{ lockdown: state.lockdown }]
      : table === "consents" ? state.consent
      : [{ section_id: LISTEN, plays_used: 1 }])),
    rpc: async () => { throw new Error("SEC-01: exam RPCs run with the service role, never the student's client"); },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => chain(() => table === "exam_sessions" ? (state.examStatus ? [{ status: state.examStatus, deadline: state.examDeadline }] : [])
      : [table === "test_seb_keys" ? { config_key: "a".repeat(64) } : { audio_path: "group-1/listening.mp3" }]),
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.calls.push({ name, args });
      return state.rpc[name] ?? ok(null);
    },
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (path: string, expires: number) => {
          state.signed.push({ bucket, path, expires });
          return { data: { signedUrl: "https://storage.example.invalid/sign/x?token=t" }, error: null };
        },
      }),
    },
  }),
}));

const exam = await import("./route");
const audio = await import("./audio/route");
const call = (fn: (req: Request) => Promise<Response>, method: string, body: unknown) =>
  fn(new Request("http://x/api/exam", { method, body: JSON.stringify(body) }));
const denied = { data: null, error: { code: "42501", message: "permission denied" } };

const row = (id: string, section: string | null, extra: Record<string, unknown> = {}) => ({
  id, section_id: section, display_order: 1, question_type: "mcq", prompt: "p", options: ["a", "b"], points: 1,
  section_title: section ? "S" : null, section_time_limit_mins: null, passage: null, max_plays: null, ...extra,
});

beforeEach(() => {
  resetRateLimits();
  state.role = "student";
  state.rpc = {};
  state.calls = [];
  state.signed = [];
  state.lockdown = "off";
  state.examStatus = null;
  state.examDeadline = new Date(Date.now() - 1000).toISOString();
  state.consent = [];
});

describe("POST /api/exam (start)", () => {
  it("is for students only", async () => {
    state.role = "teacher";
    expect((await call(exam.POST, "POST", { test_id: TEST })).status).toBe(403);
    expect((await call(exam.PUT, "PUT", { session_id: SESSION, answers: {} })).status).toBe(403);
    expect((await call(audio.POST, "POST", { session_id: SESSION, section_id: LISTEN })).status).toBe(403);
    expect(state.calls).toEqual([]);
  });

  it("refuses a proctored exam until the current telemetry consent is recorded (M8-01)", async () => {
    state.lockdown = "web";
    const res = await call(exam.POST, "POST", { test_id: TEST });
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("CONSENT_REQUIRED");
    expect(state.calls).toEqual([]);
    const { CONSENT_VERSION } = await import("@/lib/consent");
    state.consent = [{ granted: true, policy_version: CONSENT_VERSION }];
    state.rpc.start_exam = { data: null, error: null };
    expect((await call(exam.POST, "POST", { test_id: TEST })).status).toBe(404); // past the consent check: start_exam ran
    expect(state.calls.map((c) => c.name)).toEqual(["start_exam"]);
  });

  it("returns the session, sections in order with plays left, questions and the autosaved answers", async () => {
    state.rpc.start_exam = ok({ id: SESSION, deadline: "2026-12-17T10:00:00Z", unlocked_at: "2026-12-17T09:30:00Z", order_seed: 42, draft_answers: { [Q1]: "a" } });
    state.rpc.exam_questions = ok([
      row(Q1, null),
      row(Q2, LISTEN, { question_type: "listening", section_title: "Listening", section_time_limit_mins: 20, max_plays: 2 }),
      row(Q3, READ, { question_type: "gap_fill", options: [], section_title: "Reading", passage: "Once upon a time." }),
    ]);
    const before = Date.now();
    const res = await call(exam.POST, "POST", { test_id: TEST });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(state.calls).toEqual([
      { name: "start_exam", args: { p_test_id: TEST, p_client_kind: "web", p_student_id: STUDENT } },
      { name: "exam_questions", args: { p_session_id: SESSION, p_student_id: STUDENT } },
    ]);
    expect(body.session).toEqual({ id: SESSION, deadline: "2026-12-17T10:00:00Z", unlocked_at: "2026-12-17T09:30:00Z", server_now: expect.any(String) });
    expect(Date.parse(body.session.server_now)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(body.session.server_now)).toBeLessThanOrEqual(Date.now());
    expect(body.answers).toEqual({ [Q1]: "a" });
    expect(body.sections).toEqual([
      { id: null, title: null, time_limit_mins: null, passage: null, has_audio: false, max_plays: null, plays_used: 0 },
      { id: LISTEN, title: "Listening", time_limit_mins: 20, passage: null, has_audio: true, max_plays: 2, plays_used: 1 },
      { id: READ, title: "Reading", time_limit_mins: null, passage: "Once upon a time.", has_audio: false, max_plays: null, plays_used: 0 },
    ]);
    expect(body.questions.map((q: { id: string }) => q.id)).toEqual([Q1, Q2, Q3]);
    expect(JSON.stringify(body)).not.toMatch(/order_seed|correct_answer|rubric|audio_path/);
  });
});

describe("POST /api/exam on a session that is over (AUD-01)", () => {
  const P0001 = { data: null, error: { code: "P0001", message: "refused" } };
  it.each([
    ["active", P0001, 400, "EXAM_EXPIRED"],
    ["expired", P0001, 400, "EXAM_CLOSED"],
    ["locked", P0001, 400, "EXAM_CLOSED"],
    ["submitted", P0001, 400, "EXAM_CLOSED"],
    ["submitted", { data: null, error: { code: "23505", message: "submitted" } }, 409, "EXAM_CLOSED"],
    [null, P0001, 400, undefined], // never started
  ] as const)("session %s", async (status, refused, http, code) => {
    state.examStatus = status;
    state.rpc.start_exam = refused;
    const res = await call(exam.POST, "POST", { test_id: TEST });
    expect(res.status).toBe(http);
    expect((await res.json()).code).toBe(code);
  });

  it("gives no code when the teacher's resume lands right after the refusal", async () => {
    state.examStatus = "active";
    state.examDeadline = new Date(Date.now() + 60_000).toISOString();
    state.rpc.start_exam = P0001;
    const res = await call(exam.POST, "POST", { test_id: TEST });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBeUndefined();
  });

  it("also when the deadline passes between start_exam and exam_questions", async () => {
    state.examStatus = "active";
    state.rpc.start_exam = ok({ id: SESSION, deadline: "2026-12-17T10:00:00Z" });
    state.rpc.exam_questions = P0001;
    expect((await (await call(exam.POST, "POST", { test_id: TEST })).json()).code).toBe("EXAM_EXPIRED");
  });
});

describe("PUT /api/exam (autosave)", () => {
  it("saves the answers through save_exam_answers", async () => {
    state.rpc.save_exam_answers = ok("2026-12-17T09:00:00Z");
    const res = await call(exam.PUT, "PUT", { session_id: SESSION, answers: { [Q1]: "a", [Q3]: '["went"]' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ saved_at: "2026-12-17T09:00:00Z" });
    expect(state.calls).toEqual([
      { name: "save_exam_answers", args: { p_session_id: SESSION, p_answers: { [Q1]: "a", [Q3]: '["went"]' }, p_student_id: STUDENT } },
    ]);
  });

  it("passes the page and save number on, so a late save cannot win", async () => {
    state.rpc.save_exam_answers = ok("2026-12-17T09:00:00Z");
    expect((await call(exam.PUT, "PUT", { session_id: SESSION, answers: { [Q1]: "a" }, page: TEST, seq: 2 })).status).toBe(200);
    expect(state.calls[0]).toMatchObject({ args: { p_page: TEST, p_seq: 2 } });
    expect((await call(exam.PUT, "PUT", { session_id: SESSION, answers: {}, page: TEST, seq: 0 })).status).toBe(400);
  });

  it("refuses another student's session (403), a late save (400) and bad answers before any RPC", async () => {
    state.rpc.save_exam_answers = denied;
    expect((await call(exam.PUT, "PUT", { session_id: SESSION, answers: {} })).status).toBe(403);
    state.rpc.save_exam_answers = { data: null, error: { code: "P0001", message: "Bài kiểm tra đã hết hạn." } };
    const late = await call(exam.PUT, "PUT", { session_id: SESSION, answers: { [Q1]: "a" } });
    expect(late.status).toBe(400);
    expect((await late.json()).error).toBe("Bài kiểm tra đã hết hạn.");
    state.calls = [];
    expect((await call(exam.PUT, "PUT", { session_id: SESSION, answers: { "not-a-uuid": "a" } })).status).toBe(400);
    expect((await call(exam.PUT, "PUT", { session_id: SESSION, answers: { [Q1]: "x".repeat(10001) } })).status).toBe(400);
    expect(state.calls).toEqual([]);
  });
});

describe("POST /api/exam/audio", () => {
  const play = () => call(audio.POST, "POST", { session_id: SESSION, section_id: LISTEN });

  it("counts the play, then signs a 60-second URL without exposing audio_path", async () => {
    state.rpc.use_exam_audio_play = ok(2);
    const res = await play();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ url: "https://storage.example.invalid/sign/x?token=t", plays_used: 2 });
    expect(JSON.stringify(body)).not.toContain("audio_path");
    expect(state.calls).toEqual([{ name: "use_exam_audio_play", args: { p_session_id: SESSION, p_section_id: LISTEN, p_student_id: STUDENT } }]);
    expect(state.signed).toEqual([{ bucket: "exam-audio", path: "group-1/listening.mp3", expires: 60 }]);
  });

  it("answers 409 when no play is left and 403 for another student's session, with no signed URL", async () => {
    state.rpc.use_exam_audio_play = { data: null, error: { code: "PT409", message: "Bạn đã dùng hết lượt nghe của phần này." } };
    const used = await play();
    expect(used.status).toBe(409);
    expect(await used.json()).toEqual({ error: "Bạn đã dùng hết lượt nghe của phần này.", code: "NO_PLAYS_LEFT" });
    state.rpc.use_exam_audio_play = denied;
    expect((await play()).status).toBe(403);
    expect(state.signed).toEqual([]);
  });
});

describe("exam routes run no RPC before the SEB and consent checks (SEC-01, audit HIGH-1)", () => {
  const routes = () => [
    call(exam.POST, "POST", { test_id: TEST }),
    call(exam.PUT, "PUT", { session_id: SESSION, answers: {} }),
    call(audio.POST, "POST", { session_id: SESSION, section_id: LISTEN }),
  ];

  it("refuses a strict test outside Safe Exam Browser", async () => {
    state.lockdown = "strict";
    const { CONSENT_VERSION } = await import("@/lib/consent");
    state.consent = [{ granted: true, policy_version: CONSENT_VERSION }];
    for (const res of await Promise.all(routes())) {
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("SEB_REQUIRED");
    }
    expect(state.calls).toEqual([]);
  });

  it("refuses a proctored test without the current telemetry consent, also after the start", async () => {
    state.lockdown = "web";
    for (const res of await Promise.all(routes())) {
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe("CONSENT_REQUIRED");
    }
    expect(state.calls).toEqual([]);
  });
});

describe("exam routes (rule 12)", () => {
  it("never import the AI tutor", () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
    for (const file of files("src/app/api/exam")) expect(readFileSync(file, "utf8")).not.toMatch(/lib\/ai\//);
  });
});
