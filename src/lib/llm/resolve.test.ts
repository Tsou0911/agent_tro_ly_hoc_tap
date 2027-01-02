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
  refunds: [] as string[],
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
      if (name.startsWith("refund_")) {
        state.refunds.push(name);
        return { data: null, error: null };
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
import { HttpError } from "../api";
import { complete, LlmProviderError, LlmUnavailableError, type LlmConfig, type Tier } from "./client";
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
    refunds: [],
    ownerCaps: [],
    selfCaps: [],
    fromTables: [],
    marks: [],
    tokens: [],
  });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("withLlm refunds", () => {
  it("gives the student's call back only when no AI answered", async () => {
    const down = async () => { throw new LlmProviderError("quota_exhausted", "trial"); };
    await expect(withLlmFor(group, "s1", source, noAi)).resolves.toBe("trial:platform-key");
    await expect(withLlmFor({ kind: "self_learning", studentId: "s1" }, source, noAi)).resolves.toBe("trial:platform-key");
    expect(state.refunds).toEqual([]);
    await expect(withLlmFor(group, "s1", down, noAi)).resolves.toBe("no-ai");
    await expect(withLlmFor({ kind: "self_learning", studentId: "s1" }, down, noAi)).resolves.toBe("no-ai");
    expect(state.refunds).toEqual(["refund_student_llm_usage", "refund_self_learn_llm_usage"]);
  });

  it("keeps the call when the student's own input was refused", async () => {
    await withLlmFor(group, "s1", async () => { throw new LlmProviderError("rejected", "trial"); }, noAi);
    await expect(withLlmFor(group, "s1", async () => { throw new LlmUnavailableError("failed", Infinity, true); }, noAi)).rejects.toThrow();
    await withLlmFor(group, "s1", async () => { throw new LlmUnavailableError("failed", Infinity, false, true); }, noAi);
    expect(state.refunds).toEqual([]);
  });

  it("does not give back a call that was never counted", async () => {
    state.allow.student = false;
    state.allow.self_learning = false;
    await withLlmFor(group, "s1", source, noAi);
    await withLlmFor({ kind: "self_learning", studentId: "s1" }, source, noAi);
    expect(state.refunds).toEqual([]);
  });
});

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

  describe("provider outages", () => {
    const http = (code: number) => async () => new Response("{}", { status: code });
    const network = async () => { throw new TypeError("fetch failed"); };
    const answers = async () => new Response(JSON.stringify({ choices: [{ message: { content: "trial-answer" } }] }));
    const ask = (tier: Tier = "FAST") => (llm: LlmConfig) => complete(llm, tier, [{ role: "user", content: "hi" }]);
    const providers = (teacher: () => Promise<Response>, trial: () => Promise<Response>) =>
      vi.stubGlobal("fetch", vi.fn((url: string) => (url.startsWith("https://api.example.com") ? teacher() : trial())));

    beforeEach(() => {
      vi.stubEnv("LLM_BASE_URL", "http://platform.test/v1");
      vi.stubEnv("LLM_MODEL", "p-smart");
      vi.stubEnv("LLM_MODEL_FAST", "p-fast");
      for (const id of ["GEMINI", "GROQ", "OPENROUTER", "LIQUID", "CEREBRAS", "MISTRAL", "OPENAI", "DEEPSEEK"]) vi.stubEnv(`LLM_BACKUP_${id}_KEY`, "");
      vi.spyOn(console, "warn").mockImplementation(() => {});
      state.row = teacherRow();
    });

    it.each([["429", http(429)], ["503", http(503)], ["404", http(404)], ["500", http(500)], ["network", network]])(
      "teacher %s: the trial answers and the key status is untouched", async (_label, down) => {
        providers(down, answers);
        await expect(withLlm(group, ask(), noAi)).resolves.toBe("trial-answer");
        expect(state.marks).toEqual([]);
        expect(state.bumps).toEqual(["teacher", "trial"]);
      });

    it("trial busy too: noAi, and the student's daily share is counted once", async () => {
      providers(http(503), http(429));
      await expect(withLlmFor(group, "student-1", ask(), noAi)).resolves.toBe("no-ai");
      expect(state.bumps).toEqual(["student", "teacher", "trial"]);
    });

    it("self_learning busy: noAi", async () => {
      providers(answers, http(429));
      await expect(withLlmFor({ kind: "self_learning", studentId: "s1" }, ask(), noAi)).resolves.toBe("no-ai");
    });

    it("OCR_REQUIRED still reaches the browser", async () => {
      providers(answers, answers); // the teacher row has no vision model
      await expect(withLlm(group, ask("VISION"), noAi)).rejects.toMatchObject({ status: 422, code: "OCR_REQUIRED" });
      expect(state.bumps).toEqual(["teacher"]);
    });

    describe("vision outage", () => {
      const OCR = { status: 422, code: "OCR_REQUIRED" };
      const fallback = vi.fn(noAi);
      beforeEach(() => { fallback.mockClear(); state.row = teacherRow({ model_vision: "t-vision" }); });

      it.each([["429", http(429)], ["404", http(404)], ["500", http(500)], ["network", network]])("teacher %s: a working trial vision model reads the image", async (_label, down) => {
        providers(down, answers);
        await expect(withLlm(group, ask("VISION"), fallback)).resolves.toBe("trial-answer");
      });

      it.each([["429", http(429)], ["404", http(404)], ["500", http(500)], ["network", network]])("both tiers %s: OCR_REQUIRED, not noAi", async (_label, down) => {
        providers(down, down);
        await expect(withLlm(group, ask("VISION"), fallback)).rejects.toMatchObject(OCR);
        expect(state.bumps).toEqual(["teacher", "trial"]);
        expect(fallback).not.toHaveBeenCalled();
      });

      it("teacher down and no trial left, or out of time: OCR_REQUIRED", async () => {
        providers(http(404), answers);
        state.allow.trial = false;
        await expect(withLlm(group, ask("VISION"), fallback)).rejects.toMatchObject(OCR);
        state.allow.trial = true;
        state.bumps = [];
        await expect(withLlm(group, (llm) => ask("VISION")({ ...llm, deadlineAt: Date.now() - 1 }), fallback)).rejects.toMatchObject(OCR);
        expect(state.bumps).toEqual(["teacher"]);
        expect(fallback).not.toHaveBeenCalled();
      });

      it("no AI turn left at all is still noAi", async () => {
        state.allow.teacher = state.allow.trial = false;
        await expect(withLlm(group, ask("VISION"), fallback)).resolves.toBe("no-ai");
      });
    });

    it("an application HttpError inside run() is not swallowed, whatever its status", async () => {
      await expect(withLlm(group, async () => { throw new HttpError(503, "app"); }, noAi)).rejects.toThrow("app");
      expect(state.bumps).toEqual(["teacher"]);
    });

    describe("a teacher model that hangs or is slow", () => {
      const START = Date.parse("2026-12-23T03:00:00Z");
      let teacherCalls = 0;
      let trialAskedAt: number | null = null;
      /** The teacher endpoint answers after `ms`, unless the caller aborts first. */
      const slowTeacher = (ms: number) => vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit) => {
        if (!url.startsWith("https://api.example.com")) {
          trialAskedAt = Date.now() - START;
          return answers();
        }
        teacherCalls += 1;
        return new Promise<Response>((resolve, reject) => {
          init.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
          setTimeout(() => resolve(new Response(JSON.stringify({ choices: [{ message: { content: "teacher-answer" } }] }))), ms);
        });
      }));
      const turn = async (budgetMs: number) => {
        const answer = withLlm(group, (llm) => ask("SMART")({ ...llm, deadlineAt: START + budgetMs }), noAi);
        await vi.advanceTimersByTimeAsync(budgetMs - 1); // stops before the trial call's own deadline timer
        return answer;
      };
      beforeEach(() => { teacherCalls = 0; trialAskedAt = null; vi.useFakeTimers(); vi.setSystemTime(START); });
      afterEach(() => { vi.useRealTimers(); });

      it.each([[25_000, 17_000], [50_000, 25_000]])("hanging, %i ms route: asked once, then the trial answers", async (budgetMs, askedAt) => {
        slowTeacher(10 * 60_000);
        await expect(turn(budgetMs)).resolves.toBe("trial-answer");
        expect(trialAskedAt).toBe(askedAt);
        expect(teacherCalls).toBe(1);
        expect(state.bumps).toEqual(["teacher", "trial"]);
        expect(state.marks).toEqual([]);
      });

      it("slow but working: the teacher's answer is used", async () => {
        slowTeacher(16_000);
        await expect(turn(25_000)).resolves.toBe("teacher-answer");
        expect(state.bumps).toEqual(["teacher"]);
      });

      it("trial tier off: nothing is reserved, a 20 s answer in a 25 s route is used", async () => {
        vi.stubEnv("LLM_TRIAL_DAILY_CAP", "0");
        slowTeacher(20_000);
        await expect(turn(25_000)).resolves.toBe("teacher-answer");
        expect(state.bumps).toEqual(["teacher"]);
      });
    });

    it.each([["429", 429, []], ["401", 401, ["invalid"]], ["403", 403, []]])("teacher %s with under 3 s left: no trial call is spent", async (_label, code, marks) => {
      providers(http(code), answers);
      const late = (llm: LlmConfig) => ask()({ ...llm, reserveMs: 0, deadlineAt: Date.now() + 2_000 });
      await expect(withLlm(group, late, noAi)).resolves.toBe("no-ai");
      expect(state.bumps).toEqual(["teacher"]);
      expect(state.marks).toEqual(marks);
    });

    it("our own call budget running out neither leaves the teacher tier nor charges the trial", async () => {
      providers(answers, answers);
      await expect(withLlm(group, (llm) => ask()({ ...llm, budget: { maxCalls: 2, used: 2 } }), noAi)).rejects.toMatchObject({ status: 503 });
      expect(state.bumps).toEqual(["teacher"]);
    });

    it("once the turn's deadline has passed, noAi answers without spending a trial call", async () => {
      providers(answers, answers);
      const late = (llm: LlmConfig) => ask()({ ...llm, deadlineAt: Date.now() - 1 });
      await expect(withLlm(group, late, noAi)).resolves.toBe("no-ai");
      expect(state.bumps).toEqual(["teacher"]);
    });

    it("both tiers share one default deadline", async () => {
      providers(http(429), answers);
      const seen: unknown[] = [];
      await withLlm(group, (llm) => { seen.push(llm.deadlineAt); return ask()(llm); }, noAi);
      expect(seen).toEqual([expect.any(Number), seen[0]]);
    });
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
