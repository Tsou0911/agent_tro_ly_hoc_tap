import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rate-limit";

const TEACHER = "11111111-1111-4111-8111-111111111111";
const GROUP = "44444444-4444-4444-8444-444444444444";
const state = {
  role: "teacher",
  rpcs: [] as { name: string; args: Record<string, unknown> }[],
  uploads: [] as { bucket: string; path: string; contentType?: string; bytes: boolean }[],
  uploadError: null as { message: string } | null,
  room: true as boolean | null,
  usedAudio: [] as string[],
  removed: [] as string[],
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
    auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) },
    from: (table: string) => chain(() => (table === "profiles" ? [{ role: state.role }] : [{ id: GROUP, teacher_id: TEACHER, language: "English" }])),
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.rpcs.push({ name, args });
      return { data: "test-id", error: null };
    },
  }),
}));

const sebKeys: unknown[] = [];
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      insert: async (row: unknown) => { sebKeys.push([table, row]); return { error: null }; },
      select: () => ({ in: async (_col: string, paths: string[]) => ({ data: paths.filter((p) => state.usedAudio.includes(p)).map((audio_path) => ({ audio_path })), error: null }) }),
    }),
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.rpcs.push({ name, args });
      return { data: state.room, error: null };
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, file: unknown, opts: { contentType?: string }) => {
          if (state.uploadError) return { data: null, error: state.uploadError };
          state.uploads.push({ bucket, path, contentType: opts.contentType, bytes: file instanceof ArrayBuffer });
          return { data: { path }, error: null };
        },
        remove: async (paths: string[]) => { state.removed.push(...paths); return { error: null }; },
      }),
    },
  }),
}));

const { POST } = await import("./route");
const audio = await import("./audio/route");
const post = (body: unknown) => POST(new Request("http://x/api/tests", { method: "POST", body: JSON.stringify(body) }));
const exam = {
  group_id: GROUP, title: "Thi giữa kỳ",
  sections: [{ title: "Listening", time_limit_mins: 20, audio_path: `${GROUP}/0f0e0d0c-0b0a-4908-8706-050403020100.mp3`, max_plays: 2 }, { title: "Reading", passage: "Once upon a time." }],
  shuffle_questions: true, lockdown: "web", violation_policy: "lock", max_violations: 2,
  questions: [
    { question_type: "listening", prompt: "Who calls?", options: ["Anna", "Ben"], correct_answer: "Anna", points: 1, section: 1 },
    { question_type: "gap_fill", prompt: "She ___ (live) here since ___.", correct_answer: JSON.stringify(["has lived", "2020"]), points: 2, section: 2 },
    { question_type: "speaking", prompt: "Describe your town.", rubric: "Fluency, range", points: 5 },
  ],
};

beforeEach(() => {
  resetRateLimits();
  state.role = "teacher";
  state.rpcs = [];
  state.uploads = [];
  state.uploadError = null;
  state.room = true;
  state.usedAudio = [];
  state.removed = [];
});

describe("POST /api/tests exam builder (M7-03)", () => {
  it("passes sections, settings and section positions to create_test_with_questions", async () => {
    expect((await post(exam)).status).toBe(200);
    const [{ name, args }] = state.rpcs;
    expect(name).toBe("create_test_with_questions");
    expect(args.p_sections).toEqual(exam.sections);
    expect(args.p_settings).toEqual({ shuffle_questions: true, shuffle_options: false, lockdown: "web", violation_policy: "lock", max_violations: 2 });
    expect((args.p_questions as { section?: number }[]).map((q) => q.section)).toEqual([1, 2, undefined]);
  });

  it("no longer starts a test for a student: the old begin action is gone (M8-04 audit, one timer per test)", async () => {
    state.role = "student";
    expect((await post({ action: "begin", test_id: GROUP })).status).toBe(403);
    expect(state.rpcs).toEqual([]);
  });

  it("rejects a gap_fill key that is not a JSON array of answers, and a listening key outside its options", async () => {
    for (const bad of [{ correct_answer: "has lived" }, { correct_answer: "[]" }, { correct_answer: JSON.stringify(["ok", " "]) }]) {
      const questions = [{ ...exam.questions[1], ...bad }];
      expect((await post({ ...exam, questions })).status).toBe(400);
    }
    expect((await post({ ...exam, questions: [{ ...exam.questions[0], correct_answer: "Carl" }] })).status).toBe(400);
    expect(state.rpcs).toEqual([]);
  });

  it("rejects a question in a missing section and audio from another group's folder", async () => {
    expect((await post({ ...exam, questions: [{ ...exam.questions[0], section: 3 }] })).status).toBe(400);
    for (const audio_path of ["other-group/a.mp3", `${GROUP}/../55555555-5555-4555-8555-555555555555/0f0e0d0c-0b0a-4908-8706-050403020100.mp3`, `${GROUP}/a.mp3`]) {
      expect((await post({ ...exam, sections: [{ title: "L", audio_path }], questions: [exam.questions[2]] })).status).toBe(400);
    }
    expect(state.rpcs).toEqual([]);
  });
});

describe("POST /api/tests with Safe Exam Browser (M8-08)", () => {
  it("needs a 64-hex Config Key for strict tests and stores it apart from the test, never in the RPC", async () => {
    sebKeys.length = 0;
    expect((await post({ ...exam, lockdown: "strict" })).status).toBe(400);
    expect((await post({ ...exam, lockdown: "strict", seb_config_key: "xyz" })).status).toBe(400);
    expect(state.rpcs).toEqual([]);
    const key = "AB".repeat(32);
    expect((await post({ ...exam, lockdown: "strict", seb_config_key: key })).status).toBe(200);
    expect(JSON.stringify(state.rpcs[0].args)).not.toContain(key.toLowerCase());
    expect(sebKeys).toEqual([["test_seb_keys", { test_id: "test-id", config_key: key.toLowerCase() }]]);
  });
});

describe("POST /api/tests/audio (M7-03)", () => {
  const upload = (name: string, role = "teacher", groupId = GROUP) => {
    state.role = role;
    const form = new FormData();
    form.append("group_id", groupId);
    form.append("file", new File([new Uint8Array([1, 2, 3])], name));
    return audio.POST(new Request("http://x/api/tests/audio", { method: "POST", body: form }));
  };

  it("stores MP3/WAV under the group folder of exam-audio for the owning teacher only", async () => {
    expect((await upload("nghe.mp3", "student")).status).toBe(403);
    expect((await upload("nghe.ogg")).status).toBe(415);
    const res = await upload("nghe.WAV");
    expect(res.status).toBe(200);
    const { path } = await res.json();
    expect(path).toMatch(new RegExp(`^${GROUP}/[0-9a-f-]{36}\\.wav$`));
    expect(state.uploads).toEqual([{ bucket: "exam-audio", path, contentType: "audio/wav", bytes: true }]);
  });

  it("checks the quota with the file size before storing: 413 when full, 502 when Storage fails (AUD-04)", async () => {
    state.room = false;
    const full = await upload("nghe.mp3");
    expect(full.status).toBe(413);
    expect(await full.json()).toMatchObject({ code: "STORAGE_QUOTA" });
    expect(state.rpcs).toEqual([{ name: "storage_quota_left", args: { p_group_id: GROUP, p_bytes: 3 } }]);
    expect(state.uploads).toEqual([]);
    state.room = true;
    state.uploadError = { message: "Bad gateway" };
    expect((await upload("nghe.mp3")).status).toBe(502);
  });

  it("stores under the group id of the database, however the request spells it (AUD-04)", async () => {
    expect((await upload("nghe.mp3", "teacher", "ABCDEFAB-4444-4444-8444-444444444444")).status).toBe(200);
    expect(state.uploads[0].path.startsWith(`${GROUP}/`)).toBe(true);
  });
});

describe("upload limit (AUD-04)", () => {
  it("lets a test with 20 audio sections be saved twice in a minute, then answers 429", async () => {
    const send = () => {
      const form = new FormData();
      form.append("group_id", GROUP);
      form.append("file", new File([new Uint8Array([1])], "a.mp3"));
      return audio.POST(new Request("http://x/api/tests/audio", { method: "POST", body: form }));
    };
    for (let i = 0; i < 40; i++) expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(429);
    expect(state.uploads).toHaveLength(40);
  });
});

describe("DELETE /api/tests/audio (AUD-04)", () => {
  const file = (n: number, group = GROUP) => `${group}/0f0e0d0c-0b0a-4908-8706-05040302010${n}.mp3`;
  const remove = (paths: string[]) => audio.DELETE(new Request("http://x/api/tests/audio", { method: "DELETE", body: JSON.stringify({ group_id: GROUP, paths }) }));

  it("removes unused audio and keeps what a test section references", async () => {
    state.usedAudio = [file(1)];
    const res = await remove([file(1), file(2)]);
    expect(await res.json()).toEqual({ removed: 1 });
    expect(state.removed).toEqual([file(2)]);
    expect(await (await remove([file(1)])).json()).toEqual({ removed: 0 });
    expect(state.removed).toEqual([file(2)]);
  });

  it("is for the group's teacher and this group's folder only", async () => {
    for (const path of [file(1, "55555555-5555-4555-8555-555555555555"), `${GROUP}/../x.mp3`]) expect((await remove([path])).status).toBe(400);
    state.role = "student";
    expect((await remove([file(1)])).status).toBe(403);
    expect(state.removed).toEqual([]);
  });
});
