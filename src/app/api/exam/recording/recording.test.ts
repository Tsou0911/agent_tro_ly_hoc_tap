import { beforeEach, describe, expect, it, vi } from "vitest";
import { CONSENT_VERSION } from "@/lib/consent";
import { resetRateLimits } from "@/lib/rate-limit";

const STUDENT = "22222222-2222-4222-8222-222222222222";
const GROUP = "11111111-1111-4111-8111-111111111111";
const SESSION = "66666666-6666-4666-8666-666666666666";
const SPEAK = "99999999-9999-4999-8999-999999999994";
const PATH = `${GROUP}/${SESSION}/${SPEAK}.webm`;

type Result = { data: unknown; error: { code: string; message: string } | null };
const state = {
  role: "student",
  rpc: [] as Result[],
  calls: [] as { name: string; args: Record<string, unknown> }[],
  uploads: [] as { bucket: string; path: string; type: string; upsert: boolean; size: number }[],
  stt: "whisper-1" as string | null,
  transcript: null as { segments: { start_ms: number; end_ms: number; text: string }[]; durationSeconds: number | null } | null,
  transcribed: [] as string[],
  lockdown: "off",
  samples: [] as unknown[],
  samplesFail: false,
  storageFails: false,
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
    // profiles → role; exam_sessions/tests → the session's test and its lockdown (SEB M8-08, consent M8-01).
    from: (table: string) => chain(() => (table === "profiles" ? [{ role: state.role }]
      : table === "exam_sessions" ? [{ test_id: "t" }]
      : table === "tests" ? [{ lockdown: state.lockdown }]
      : state.consent)),
    rpc: async () => { throw new Error("SEC-01: exam RPCs run with the service role, never the student's client"); },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => (table === "voice_baselines" ? {
      upsert: async (row: unknown) => { if (state.samplesFail) throw new Error("down"); state.samples.push(row); return { error: null }; },
      delete: () => { state.samples.push("deleted"); return chain(() => []); },
    } : chain(() => [{ config_key: "a".repeat(64) }])),
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.calls.push({ name, args });
      return state.rpc.shift() ?? { data: PATH, error: null };
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, file: Blob, opts: { contentType: string; upsert: boolean }) => {
          state.uploads.push({ bucket, path, type: opts.contentType, upsert: opts.upsert, size: file.size });
          return state.storageFails ? { data: null, error: { message: "down" } } : { data: { path }, error: null };
        },
      }),
    },
  }),
}));
vi.mock("@/lib/llm/client", () => ({
  sttModel: () => state.stt,
  transcribe: async (_audio: Blob, filename: string) => {
    state.transcribed.push(filename);
    return state.transcript;
  },
}));

const { POST } = await import("./route");
function send(file: Blob | null = new File([new Uint8Array(2048)], "a.webm", { type: "audio/webm;codecs=opus" }), questionId = SPEAK) {
  const form = new FormData();
  form.set("session_id", SESSION);
  form.set("question_id", questionId);
  if (file) form.set("file", file, "answer");
  return POST(new Request("http://x/api/exam/recording", { method: "POST", body: form }));
}
const denied: Result = { data: null, error: { code: "42501", message: "permission denied" } };

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_VOICE_ENABLED", "on");
  resetRateLimits();
  state.role = "student";
  state.rpc = [];
  state.calls = [];
  state.uploads = [];
  state.stt = "whisper-1";
  state.transcript = { segments: [{ start_ms: 0, end_ms: 900, text: "I live in Hue." }, { start_ms: 900, end_ms: 2000, text: "It is old." }], durationSeconds: 2 };
  state.transcribed = [];
  state.lockdown = "off";
  state.consent = [];
  state.samples = [];
  state.samplesFail = false;
  state.storageFails = false;
});

describe("POST /api/exam/recording", () => {
  it("records nothing while voice features are off (D8)", async () => {
    vi.stubEnv("NEXT_PUBLIC_VOICE_ENABLED", "");
    expect((await send()).status).toBe(404);
    expect(state.calls).toEqual([]);
    expect(state.uploads).toEqual([]);
  });

  it("is for students only", async () => {
    state.role = "teacher";
    expect((await send()).status).toBe(403);
    expect(state.calls).toEqual([]);
    expect(state.uploads).toEqual([]);
  });

  it("stores the recording, then saves the transcript as the draft answer through save_exam_recording", async () => {
    const res = await send();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ transcript: "I live in Hue. It is old." });
    const args = { p_session_id: SESSION, p_question_id: SPEAK, p_ext: "webm", p_student_id: STUDENT };
    expect(state.calls).toEqual([
      { name: "save_exam_recording", args },
      { name: "save_exam_recording", args: { ...args, p_transcript: "I live in Hue. It is old." } },
    ]);
    expect(state.uploads).toEqual([{ bucket: "exam-recordings", path: PATH, type: "audio/webm", upsert: true, size: 2048 }]);
    expect(state.transcribed).toEqual(["answer.webm"]);
  });

  it("keeps pace and pauses for READ_ALOUD only with voice_baseline consent, and never fails the answer (M8-07)", async () => {
    const segments = Array.from({ length: 6 }, (_, i) => ({ start_ms: i * 4000, end_ms: i * 4000 + 3000, text: "I live in an old city" }));
    state.transcript = { segments, durationSeconds: 24 };
    expect((await send()).status).toBe(200);
    expect(state.samples).toEqual([]);
    state.consent = [{ granted: true, policy_version: CONSENT_VERSION }];
    expect((await send()).status).toBe(200);
    expect(state.samples).toEqual([{
      session_id: SESSION, question_id: SPEAK, group_id: PATH.split("/")[0], student_id: STUDENT,
      features: { wpm: expect.any(Number), pause_mean_ms: 1000, pause_cv: 0, words: 36 },
    }]);
    state.samplesFail = true;
    expect((await send()).status).toBe(200);
    // A shorter re-recording has nothing to measure: the old sample goes.
    state.samplesFail = false;
    state.samples = [];
    state.transcript = { segments: segments.slice(0, 1), durationSeconds: 3 };
    expect((await send()).status).toBe(200);
    expect(state.samples).toEqual(["deleted"]);
  });

  it("runs no RPC and stores nothing outside SEB on a strict test or without consent on a proctored one (SEC-01)", async () => {
    state.lockdown = "strict";
    state.consent = [{ granted: true, policy_version: CONSENT_VERSION }];
    const seb = await send();
    expect(seb.status).toBe(403);
    expect((await seb.json()).code).toBe("SEB_REQUIRED");
    state.lockdown = "web";
    state.consent = [];
    const consent = await send();
    expect(consent.status).toBe(403);
    expect((await consent.json()).code).toBe("CONSENT_REQUIRED");
    expect(state.calls).toEqual([]);
    expect(state.uploads).toEqual([]);
    state.consent = [{ granted: true, policy_version: CONSENT_VERSION }];
    expect((await send()).status).toBe(200);
    expect(state.calls.map((c) => c.args.p_student_id)).toEqual([STUDENT, STUDENT]);
  });

  it("refuses another student's session and a non-speaking question (SQL 42501 → 403) before any upload", async () => {
    state.rpc = [denied];
    expect((await send()).status).toBe(403);
    state.rpc = [denied];
    expect((await send(undefined, "99999999-9999-4999-8999-999999999991")).status).toBe(403);
    expect(state.uploads).toEqual([]);
    expect(state.transcribed).toEqual([]);
  });

  it("answers 429 without uploading or transcribing once the session used its recordings (audit fix)", async () => {
    state.rpc = [{ data: null, error: { code: "PT429", message: "limit" } }];
    const res = await send();
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe("RECORDING_LIMIT");
    expect(state.uploads).toEqual([]);
    expect(state.transcribed).toEqual([]);
  });

  it("keeps the recording and asks for a typed answer when speech-to-text is off (422) or fails (502)", async () => {
    state.stt = null;
    const off = await send();
    expect(off.status).toBe(422);
    expect((await off.json()).code).toBe("STT_OFF");
    state.stt = "whisper-1";
    state.transcript = null;
    const failed = await send();
    expect(failed.status).toBe(502);
    expect((await failed.json()).code).toBe("STT_FAILED");
    expect(state.uploads).toHaveLength(2);
    expect(state.calls.every((c) => !("p_transcript" in c.args))).toBe(true);
  });

  it("gives the try back when storage refuses the file", async () => {
    state.storageFails = true;
    expect((await send()).status).toBe(502);
    expect(state.calls.map((c) => c.name)).toEqual(["save_exam_recording", "refund_exam_recording"]);
    expect(state.transcribed).toEqual([]);
  });

  it("refuses a wrong type (415), a too large file (413) and a missing file (400) before the RPC", async () => {
    expect((await send(new File(["hi"], "a.txt", { type: "text/plain" }))).status).toBe(415);
    expect((await send(new File([new Uint8Array(4 * 1024 * 1024 + 1)], "a.webm", { type: "audio/webm" }))).status).toBe(413);
    expect((await send(null)).status).toBe(400);
    expect((await send(undefined, "not-a-uuid")).status).toBe(400);
    expect(state.calls).toEqual([]);
    expect(state.uploads).toEqual([]);
  });

  it("answers 400 when the session closed or ran out of time", async () => {
    state.rpc = [{ data: null, error: { code: "P0001", message: "Bài kiểm tra đã hết hạn." } }];
    const late = await send();
    expect(late.status).toBe(400);
    expect((await late.json()).error).toBe("Bài kiểm tra đã hết hạn.");
    expect(state.uploads).toEqual([]);
  });
});
