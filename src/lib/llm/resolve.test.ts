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

type Source = "teacher" | "trial";
const state = {
  row: null as Record<string, unknown> | null,
  allow: { teacher: true, trial: true } as Record<Source, boolean>,
  bumps: [] as Source[],
  marks: [] as string[],
  tokens: [] as Record<string, unknown>[],
};
vi.mock("../supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.row, error: null }) }) }),
      update: (values: { status: string }) => ({
        eq: async () => {
          state.marks.push(values.status);
          return { error: null };
        },
      }),
    }),
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === "bump_llm_usage") {
        state.bumps.push(args.p_source as Source);
        return { data: state.allow[args.p_source as Source], error: null };
      }
      state.tokens.push(args);
      return { data: null, error: null };
    },
  }),
}));

import { sealSecret, teacherKeyContext } from "../crypto/secret-box";
import { LlmProviderError, type LlmConfig } from "./client";
import { trialDailyCap, withLlm } from "./resolve";

const group = { id: "group-1", teacher_id: "teacher-1" };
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
  Object.assign(state, { row: null, allow: { teacher: true, trial: true }, bumps: [], marks: [], tokens: [] });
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

  it("marks a key that cannot be decrypted (copied from another teacher) as invalid", async () => {
    state.row = teacherRow({}, teacherKeyContext("someone-else"));
    await expect(withLlm(group, source, noAi)).resolves.toBe("trial:platform-key");
    expect(state.marks).toEqual(["invalid"]);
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
    expect(state.tokens).toEqual([{ p_group_id: "group-1", p_source: "trial", p_prompt: 12, p_completion: 3 }]);
  });

  it("reads LLM_TRIAL_DAILY_CAP with a safe default", () => {
    expect(trialDailyCap()).toBe(50);
    vi.stubEnv("LLM_TRIAL_DAILY_CAP", "7");
    expect(trialDailyCap()).toBe(7);
    vi.stubEnv("LLM_TRIAL_DAILY_CAP", "-3");
    expect(trialDailyCap()).toBe(50);
  });
});
