import "server-only";
import { createAdminClient } from "../supabase/admin";
import { SecretBoxError, openSecret, teacherKeyContext } from "../crypto/secret-box";
import { envLlmConfig, LlmProviderError, LlmUnavailableError, type LlmConfig, type LlmSource } from "./client";
import { safeLlmBaseUrl } from "./presets";

export type LlmGroup = { id: string; teacher_id: string };
export type LlmPolicy =
  | { kind: "classroom"; group: LlmGroup; studentId: string | null }
  | { kind: "self_learning"; studentId: string };

/** Classroom time budget over all tiers, for routes that set no deadlineAt of their own (their maxDuration is 60 s). */
const TURN_BUDGET_MS = 50_000;
/** Time the teacher tier leaves for the trial, so a teacher model that hangs does not use up the whole turn (25 s in /api/chat). */
const TRIAL_RESERVE_MS = 8_000;
/** With less time than this a trial run could only fail, and would still use up the group's trial cap. */
const MIN_TRIAL_MS = 3_000;

type Admin = ReturnType<typeof createAdminClient>;

function envCap(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const cap = Number(raw);
  return Number.isInteger(cap) && cap >= 0 ? cap : fallback;
}

/** LLM_TRIAL_DAILY_CAP: platform-key calls per group per day; 0 turns the trial tier off. */
export const trialDailyCap = () => envCap("LLM_TRIAL_DAILY_CAP", 50);
/** LLM_TRIAL_TEACHER_DAILY_CAP: platform-key calls per teacher per day over all their groups (stops group farming). */
export const trialTeacherDailyCap = () => envCap("LLM_TRIAL_TEACHER_DAILY_CAP", 150);
/**
 * LLM_TRIAL_GLOBAL_DAILY_CAP: platform-key calls per day over all classroom groups.
 * Default 1500 is carved out of the 2000 total platform ceiling (500 reserved for self_learning).
 */
export const trialGlobalDailyCap = () => envCap("LLM_TRIAL_GLOBAL_DAILY_CAP", 1500);
/** LLM_STUDENT_DAILY_CAP: AI calls one student may use per group per day, over every tier. */
export const studentDailyCap = () => envCap("LLM_STUDENT_DAILY_CAP", 40);
/** LLM_SELF_LEARN_STUDENT_DAILY_CAP: self-learning AI calls per student per day (default 10). */
export const selfLearnStudentDailyCap = () => envCap("LLM_SELF_LEARN_STUDENT_DAILY_CAP", 10);
/** LLM_SELF_LEARN_GLOBAL_DAILY_CAP: self-learning AI calls per day platform-wide (default 500, isolated from classroom). */
export const selfLearnGlobalDailyCap = () => envCap("LLM_SELF_LEARN_GLOBAL_DAILY_CAP", 500);

async function bump(admin: Admin, groupId: string, source: LlmSource, cap: number, ownerCap: number | null = null, globalCap: number | null = null) {
  const { data, error } = await admin.rpc("bump_llm_usage", {
    p_group_id: groupId, p_source: source, p_cap: cap, p_owner_cap: ownerCap, p_global_cap: globalCap,
  });
  if (error) throw new Error("bump_llm_usage failed");
  return data === true;
}

function withClassroomUsage(admin: Admin, groupId: string, config: LlmConfig): LlmConfig {
  return {
    ...config,
    onUsage: async ({ source, promptTokens, completionTokens }) => {
      await admin.rpc("add_llm_tokens", { p_group_id: groupId, p_source: source, p_prompt: promptTokens, p_completion: completionTokens });
    },
  };
}

function withSelfLearnUsage(admin: Admin, studentId: string, config: LlmConfig): LlmConfig {
  return {
    ...config,
    onUsage: async ({ promptTokens, completionTokens }) => {
      await admin.rpc("add_self_llm_tokens", { p_student_id: studentId, p_prompt: promptTokens, p_completion: completionTokens });
    },
  };
}

const vnDate = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
/** Provider quotas are mostly daily: a key marked exhausted on an earlier VN day is tried again (and re-marked if still out). */
const quotaMayHaveReset = (markedAt: string) => vnDate(Date.parse(markedAt)) < vnDate(Date.now());

type TeacherConfig = { config: LlmConfig; ciphertext: string };

/** Marks the key bad only if it is still the one this request used (the teacher may have saved a new one meanwhile). */
async function markTeacherKey(admin: Admin, teacherId: string, ciphertext: string, status: "invalid" | "quota_exhausted") {
  await admin.from("teacher_llm_settings").update({ status, updated_at: new Date().toISOString() })
    .eq("teacher_id", teacherId).eq("key_ciphertext", ciphertext);
}

/** Tier 1 (classroom only): the group teacher's verified key, inside the teacher's daily cap. Null when unusable. */
async function teacherTier(admin: Admin, group: LlmGroup): Promise<TeacherConfig | null> {
  const { data: row, error } = await admin.from("teacher_llm_settings").select("*").eq("teacher_id", group.teacher_id).maybeSingle();
  if (error) throw new Error("teacher_llm_settings read failed");
  if (!row || !(row.status === "ok" || (row.status === "quota_exhausted" && quotaMayHaveReset(row.updated_at)))) return null;
  // Re-checked at call time: the allowlist may have shrunk since the row was saved.
  const baseUrl = safeLlmBaseUrl(row.base_url);
  if (!baseUrl) return null;
  let apiKey: string;
  try {
    apiKey = openSecret(
      { ciphertext: row.key_ciphertext, iv: row.key_iv, tag: row.key_tag, version: row.key_version },
      teacherKeyContext(group.teacher_id),
    );
  } catch (err) {
    if (!(err instanceof SecretBoxError)) throw err;
    console.warn(`teacher key skipped: ${err.failure}`);
    return null;
  }
  if (!(await bump(admin, group.id, "teacher", row.daily_cap_per_group))) return null;
  const config = withClassroomUsage(admin, group.id, {
    source: "teacher",
    baseUrl,
    apiKey,
    models: { smart: [row.model_smart], fast: [row.model_fast], vision: row.model_vision ? [row.model_vision] : [] },
  });
  return { config, ciphertext: row.key_ciphertext };
}

/** Tier 2 (classroom): the platform key from env, capped per group, per teacher and platform-wide per day. */
async function trialTier(admin: Admin, group: LlmGroup): Promise<LlmConfig | null> {
  const cap = trialDailyCap();
  if (cap < 1 || !(await bump(admin, group.id, "trial", cap, trialTeacherDailyCap(), trialGlobalDailyCap()))) return null;
  return withClassroomUsage(admin, group.id, envLlmConfig());
}

/** No AI answered: the student's daily call is given back. Best effort, a failed refund must not lose the reply. */
async function refund(call: PromiseLike<{ error: unknown }>) {
  const { error } = await call;
  if (error) console.warn("LLM call refund failed");
}

const causedByInput = (err: unknown) =>
  (err instanceof LlmUnavailableError && (err.vision || err.mayBeInput)) || (err instanceof LlmProviderError && err.failure === "rejected");

/** Self-learning policy: Platform Trial via llm_self_usage → No AI. Never touches teacher_llm_settings or group_id. */
async function runSelfLearningPolicy<T>(
  admin: Admin,
  studentId: string,
  run: (llm: LlmConfig) => Promise<T>,
  noAi: () => T | Promise<T>,
): Promise<T> {
  const studentCap = selfLearnStudentDailyCap();
  const globalCap = selfLearnGlobalDailyCap();
  if (studentCap < 1 || globalCap < 1) return noAi();
  const { data, error } = await admin.rpc("bump_self_learn_llm_usage", {
    p_student_id: studentId,
    p_student_cap: studentCap,
    p_global_cap: globalCap,
  });
  if (error) throw new Error("bump_self_learn_llm_usage failed");
  if (data !== true) return noAi();
  const llm = withSelfLearnUsage(admin, studentId, envLlmConfig());
  try {
    return await run(llm);
  } catch (err) {
    if (!(err instanceof LlmProviderError || err instanceof LlmUnavailableError)) throw err;
    console.warn(`platform LLM failed (self_learning): ${err.failure}`);
    if (!causedByInput(err)) await refund(admin.rpc("refund_self_learn_llm_usage", { p_student_id: studentId }));
    return noAi();
  }
}

/** Classroom policy: Teacher key → Platform Trial → No AI. */
async function runClassroomPolicy<T>(
  admin: Admin,
  group: LlmGroup,
  studentId: string | null,
  run: (llm: LlmConfig) => Promise<T>,
  noAi: () => T | Promise<T>,
): Promise<T> {
  if (studentId) {
    const { data, error } = await admin.rpc("bump_student_llm_usage", { p_group_id: group.id, p_student_id: studentId, p_cap: studentDailyCap() });
    if (error) throw new Error("bump_student_llm_usage failed");
    if (data !== true) return noAi();
  }
  const deadlineAt = Date.now() + TURN_BUDGET_MS;
  // No tier could answer: after a vision outage OCR in the browser still works, noAi() would lose the image.
  let ocrRequired: LlmUnavailableError | undefined;
  // A picture no model can read, a request the provider refuses or one that times out is the student's own input: no refund, or one student
  // could use up the class budget by sending it again and again.
  let ownInput = false;
  const giveUp = async () => {
    if (studentId && !ownInput) await refund(admin.rpc("refund_student_llm_usage", { p_group_id: group.id, p_student_id: studentId }));
    if (ocrRequired) throw ocrRequired;
    return noAi();
  };
  const teacher = await teacherTier(admin, group);
  if (teacher) {
    try {
      return await run({ ...teacher.config, deadlineAt, reserveMs: trialDailyCap() > 0 ? TRIAL_RESERVE_MS : 0 });
    } catch (err) {
      ownInput ||= causedByInput(err);
      if (err instanceof LlmUnavailableError) {
        console.warn(`teacher LLM unavailable: ${err.failure}`);
        if (err.vision) ocrRequired = err;
      } else if (!(err instanceof LlmProviderError) || err.source !== "teacher") {
        throw err;
      } else if (err.failure !== "rejected") {
        await markTeacherKey(admin, group.teacher_id, teacher.ciphertext, err.failure === "invalid_key" ? "invalid" : "quota_exhausted");
      }
      if (err.deadlineAt - Date.now() < MIN_TRIAL_MS) return giveUp();
    }
  }
  const trial = await trialTier(admin, group);
  if (trial) {
    try {
      return await run({ ...trial, deadlineAt });
    } catch (err) {
      if (!(err instanceof LlmProviderError || err instanceof LlmUnavailableError)) throw err;
      ownInput ||= causedByInput(err);
      console.warn(`platform LLM failed: ${err.failure}`);
      if (err instanceof LlmUnavailableError && err.vision) ocrRequired = err;
    }
  }
  return giveUp();
}

/**
 * Dual-policy AI gateway:
 * - `classroom`: Teacher key → Platform Trial → `noAi()`
 * - `self_learning`: Platform Trial (`llm_self_usage`, 10/student/day, 500/global/day) → `noAi()`
 *
 * A tier is left when its key fails (LlmProviderError) or its provider is down (LlmUnavailableError); any other error is
 * thrown to the caller. A vision outage that no tier could make up for ends in 422 OCR_REQUIRED instead of `noAi()`.
 * `run` may be called once per tier, so it must have no side effect before its last LLM call.
 *
 * Also supports the legacy `(group, studentId, run, noAi)` classroom signature for existing routes.
 */
export function withLlm<T>(
  policy: LlmPolicy,
  run: (llm: LlmConfig) => Promise<T>,
  noAi: () => T | Promise<T>,
): Promise<T>;
export function withLlm<T>(
  group: LlmGroup,
  studentId: string | null,
  run: (llm: LlmConfig) => Promise<T>,
  noAi: () => T | Promise<T>,
): Promise<T>;
export async function withLlm<T>(
  policyOrGroup: LlmPolicy | LlmGroup,
  studentOrRun: string | null | ((llm: LlmConfig) => Promise<T>),
  runOrNoAi: ((llm: LlmConfig) => Promise<T>) | (() => T | Promise<T>),
  maybeNoAi?: () => T | Promise<T>,
): Promise<T> {
  const admin = createAdminClient();
  if ("kind" in policyOrGroup) {
    const run = studentOrRun as (llm: LlmConfig) => Promise<T>;
    const noAi = runOrNoAi as () => T | Promise<T>;
    if (policyOrGroup.kind === "self_learning") {
      return runSelfLearningPolicy(admin, policyOrGroup.studentId, run, noAi);
    }
    return runClassroomPolicy(admin, policyOrGroup.group, policyOrGroup.studentId, run, noAi);
  }
  return runClassroomPolicy(
    admin,
    policyOrGroup,
    studentOrRun as string | null,
    runOrNoAi as (llm: LlmConfig) => Promise<T>,
    maybeNoAi as () => T | Promise<T>,
  );
}
