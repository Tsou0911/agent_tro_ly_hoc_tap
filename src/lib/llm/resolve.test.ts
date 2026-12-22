import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../api", () => ({
  HttpError: class HttpError extends Error {
    constructor(readonly status: number, message: string, readonly code?: string) {
      super(message);
    }
  },
}));

type Source = "teacher" | "trial" | "student" | "self_learning";
const state = {
  row: null as Record<string, unknown> | null,
  allow: { teacher: true, trial: true, student: true, self_learning: true } as Record<Source, boolean>,
  bumps: [] as Source[],
  ownerCaps: [] as unknown[],
  selfCaps: [] as unknown[],
  fromTables: [] as string[],
  marks: [] as string[],
  tokens: [] as Record<string, unknown>[],
};
vi.mock("../supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      state.fromTables.push(table);
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.row, error: null }) }) }),
        update: (values: { status: string }) => {
          state.marks.push(values.status);
          const filter = { eq: () => filter, then: (resolve: (v: unknown) => void) => resolve({ error: null }) };
          return filter;
        },
      };
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === "bump_student_llm_usage") {
        state.bumps.push("student");
        return { data: state.allow.student, error: null };
      }
      if (name === "bump_self_learn_llm_usage") {
        state.bumps.push("self_learning");
        state.selfCaps.push(args.p_student_cap, args.p_global_cap);
        return { data: state.allow.self_learning, error: null };
      }
      if (name === "bump_llm_usage") {
        state.bumps.push(args.p_source as Source);
        if (args.p_source === "trial") state.ownerCaps.push(args.p_owner_cap, args.p_global_cap);
        return { data: state.allow[args.p_source as Source], error: null };
      }
      state.tokens.push({ _rpc: name, ...args });
      return { data: null, error: null };
    },
  }),
}));

import { sealSecret, teacherKeyContext } from "../crypto/secret-box";
import { LlmProviderError, type LlmConfig } from "./client";
import { trialDailyCap, withLlm as withLlmFor } from "./resolve";

const group = { id: "group-1", teacher_id: "teacher-1" };
// Most cases run without a student (teacher-run AI); the student cap has its own tests.
const withLlm = <T>(g: typeof group, run: (llm: LlmConfig) => Promise<T>, fallback: () => T) => withLlmFor(g, null, run, fallback);
const noAi = () => "no-ai";
const source = async (llm: LlmConfig) => `${llm.source}:${llm.apiKey}`;

function teacherRow(overrides: Record<string, unknown> = {}, context = teacherKeyContext(group.teacher_id)) {
  const sealed = sealSecret("sk-teacher-key-1234", context);
  return {
    teacher_id: group.teacher_id, base_url: "https://api.example.com/v1", model_smart: "smart", model_fast: "fast", model_vision: null,
    daily_cap_per_group: 100, key_ciphertext: sealed.ciphertext, key_iv: sealed.iv, key_tag: sealed.tag, key_version: sealed.version,
    status: "ok", ...overrides,
  };
}

beforeEach(() => {
  vi.stubEnv("LLM_KEY_SECRET", randomBytes(32).toString("base64"));
  vi.stubEnv("LLM_KEY_VERSION", "");
  vi.stubEnv("LLM_API_KEY", "platform-key");
  vi.stubEnv("LLM_TRIAL_DAILY_CAP", "");
  vi.stubEnv("LLM_ALLOWED_HOSTS", "api.example.com");
  vi.stubEnv("LLM_TRIAL_TEACHER_DAILY_CAP", "");
  vi.stubEnv("LLM_STUDENT_DAILY_CAP", "");
  vi.stubEnv("LLM_SELF_LEARN_STUDENT_DAILY_CAP", "");
  vi.stubEnv("LLM_SELF_LEARN_GLOBAL_DAILY_CAP", "");
  Object.assign(state, {
    row: null,
    allow: { teacher: true, trial: true, student: true, self_learning: true },
    bumps: [],
    ownerCaps: [],
    selfCaps: [],
    fromTables: [],
    marks: [],
    tokens: [],
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("withLlm tiers", () => {
  it("uses the teacher key when verified and under the cap", async () => {
    state.row = teacherRow();
    await expect(withLlm<unknown>(group, async (llm) => [llm.source, llm.apiKey, llm.baseUrl, llm.models.vision], noAi))
      .resolves.toEqual(["teacher", "sk-teacher-key-1234", "https://api.example.com/v1", []]);
    expect(state.bumps).toEqual(["teacher"]);
  });

  it("falls back to trial without a teacher key, or when it is not verified", async () => {
    await expect(withLlm(group, source, noAi)).resolves.toBe("trial:platform-key");
    state.row = teacherRow({ status: "invalid" });
    await expect(withLlm(group, source, noAi)).resolves.toBe("trial:platform-key");
    expect(state.bumps).toEqual(["trial", "trial"]);
  });

  it("retries a quota_exhausted key on a later VN day only", async () => {
    state.row = teacherRow({ status: "quota_exhausted", updated_at: new Date().toISOString() });
    await expect(withLlm(group, source, noAi)).resolves.toBe("trial:platform-key");
    state.row = teacherRow({ status: "quota_exhausted", updated_at: new Date(Date.now() - 2 * 86_400_000).toISOString() });
    await expect(withLlm(group, source, noAi)).resolves.toBe("teacher:sk-teacher-key-1234");
  });

  it("falls back to trial when the teacher cap is reached", async () => {
    state.row = teacherRow();
    state.allow.teacher = false;
    await expect(withLlm(group, source, noAi)).resolves.toBe("trial:platform-key");
    expect(state.bumps).toEqual(["teacher", "trial"]);
  });

  it("marks a rejected teacher key and retries the request on trial", async () => {
    state.row = teacherRow();
    const run = vi.fn(async (llm: LlmConfig) => {
      if (llm.source === "teacher") throw new LlmProviderError("quota_exhausted", "teacher");
      return "trial-answer";
    });
    await expect(withLlm(group, run, noAi)).resolves.toBe("trial-answer");
    expect(state.marks).toEqual(["quota_exhausted"]);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("skips (does not mark) a key that cannot be decrypted, without counting a teacher call", async () => {
    state.row = teacherRow({}, teacherKeyContext("someone-else"));
    await expect(withLlm(group, source, noAi)).resolves.toBe("trial:platform-key");
    expect(state.marks).toEqual([]);
    expect(state.bumps).toEqual(["trial"]);
  });

  it("does not mark the key on a 403 (may be moderation of one input)", async () => {
    state.row = teacherRow();
    const run = async (llm: LlmConfig) => {
      if (llm.source === "teacher") throw new LlmProviderError("rejected", "teacher");
      return "trial-answer";
    };
    await expect(withLlm(group, run, noAi)).resolves.toBe("trial-answer");
    expect(state.marks).toEqual([]);
  });

  it("skips a teacher key whose host is no longer allowlisted", async () => {
    state.row = teacherRow();
    vi.stubEnv("LLM_ALLOWED_HOSTS", "");
    await expect(withLlm(group, source, noAi)).resolves.toBe("trial:platform-key");
    expect(state.bumps).toEqual(["trial"]);
  });

  it("passes the per-teacher and platform-wide trial budgets to the RPC", async () => {
    vi.stubEnv("LLM_TRIAL_TEACHER_DAILY_CAP", "9");
    vi.stubEnv("LLM_TRIAL_GLOBAL_DAILY_CAP", "500");
    await withLlm(group, source, noAi);
    expect(state.ownerCaps).toEqual([9, 500]);
  });

  it("stops a student who used their daily share before any tier is touched", async () => {
    state.allow.student = false;
    await expect(withLlmFor(group, "student-1", source, noAi)).resolves.toBe("no-ai");
    expect(state.bumps).toEqual(["student"]);
    state.allow.student = true;
    state.bumps = [];
    await expect(withLlmFor(group, "student-1", source, noAi)).resolves.toBe("trial:platform-key");
    expect(state.bumps).toEqual(["student", "trial"]);
  });

  it("does not blame the teacher when the server secret is missing", async () => {
    state.row = teacherRow();
    vi.stubEnv("LLM_KEY_SECRET", "");
    await expect(withLlm(group, source, noAi)).resolves.toBe("trial:platform-key");
    expect(state.marks).toEqual([]);
  });

  it("returns noAi when both tiers are used up or the trial is off", async () => {
    state.allow.trial = false;
    await expect(withLlm(group, source, noAi)).resolves.toBe("no-ai");
    vi.stubEnv("LLM_TRIAL_DAILY_CAP", "0");
    state.bumps = [];
    await expect(withLlm(group, source, noAi)).resolves.toBe("no-ai");
    expect(state.bumps).toEqual([]);
  });

  it("returns noAi when the platform key is rejected", async () => {
    await expect(withLlm(group, async () => { throw new LlmProviderError("invalid_key", "trial"); }, noAi)).resolves.toBe("no-ai");
  });

  it("propagates other errors", async () => {
    await expect(withLlm(group, async () => { throw new Error("boom"); }, noAi)).rejects.toThrow("boom");
  });

  it("records tokens for the tier that answered", async () => {
    await withLlm<unknown>(group, async (llm) => llm.onUsage?.({ source: llm.source, model: "m", promptTokens: 12, completionTokens: 3 }), noAi);
    expect(state.tokens).toEqual([{ _rpc: "add_llm_tokens", p_group_id: "group-1", p_source: "trial", p_prompt: 12, p_completion: 3 }]);
  });

  it("self_learning policy uses llm_self_usage (10/student, 500/global), never reads teacher_llm_settings, and falls back to noAi", async () => {
    state.row = teacherRow();
    await expect(
      withLlmFor({ kind: "self_learning", studentId: "student-self-1" }, async (llm) => {
        await llm.onUsage?.({ source: llm.source, model: "m", promptTokens: 20, completionTokens: 15 });
        return `${llm.source}:${llm.apiKey}`;
      }, noAi),
    ).resolves.toBe("trial:platform-key");
    expect(state.fromTables).toEqual([]);
    expect(state.bumps).toEqual(["self_learning"]);
    expect(state.selfCaps).toEqual([10, 500]);
    expect(state.tokens).toEqual([{ _rpc: "add_self_llm_tokens", p_student_id: "student-self-1", p_prompt: 20, p_completion: 15 }]);

    state.allow.self_learning = false;
    await expect(withLlmFor({ kind: "self_learning", studentId: "student-self-1" }, source, noAi)).resolves.toBe("no-ai");

    state.allow.self_learning = true;
    await expect(
      withLlmFor({ kind: "self_learning", studentId: "student-self-1" }, async () => {
        throw new LlmProviderError("quota_exhausted", "trial");
      }, noAi),
    ).resolves.toBe("no-ai");
    expect(state.fromTables).toEqual([]);
  });

  it("classroom discriminated policy routes through teacher -> trial -> noAi", async () => {
    state.row = teacherRow();
    await expect(
      withLlmFor({ kind: "classroom", group, studentId: "student-1" }, source, noAi),
    ).resolves.toBe("teacher:sk-teacher-key-1234");
    expect(state.bumps).toEqual(["student", "teacher"]);
  });

  it("reads LLM_TRIAL_DAILY_CAP with a safe default", () => {
    expect(trialDailyCap()).toBe(50);
    vi.stubEnv("LLM_TRIAL_DAILY_CAP", "7");
    expect(trialDailyCap()).toBe(7);
    vi.stubEnv("LLM_TRIAL_DAILY_CAP", "-3");
    expect(trialDailyCap()).toBe(50);
  });
});
