import "server-only";
import { createAdminClient } from "../supabase/admin";
import { SecretBoxError, openSecret, teacherKeyContext } from "../crypto/secret-box";
import { envLlmConfig, LlmProviderError, type LlmConfig, type LlmSource } from "./client";
import { safeLlmBaseUrl } from "./presets";

type Group = { id: string; teacher_id: string };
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
/** LLM_TRIAL_GLOBAL_DAILY_CAP: platform-key calls per day over all groups (stops farming via many teacher accounts). */
export const trialGlobalDailyCap = () => envCap("LLM_TRIAL_GLOBAL_DAILY_CAP", 2000);
/** LLM_STUDENT_DAILY_CAP: AI calls one student may use per group per day, over every tier. */
export const studentDailyCap = () => envCap("LLM_STUDENT_DAILY_CAP", 40);

async function bump(admin: Admin, groupId: string, source: LlmSource, cap: number, ownerCap: number | null = null, globalCap: number | null = null) {
  const { data, error } = await admin.rpc("bump_llm_usage", {
    p_group_id: groupId, p_source: source, p_cap: cap, p_owner_cap: ownerCap, p_global_cap: globalCap,
  });
  if (error) throw new Error("bump_llm_usage failed");
  return data === true;
}

function withUsage(admin: Admin, groupId: string, config: LlmConfig): LlmConfig {
  return {
    ...config,
    onUsage: async ({ source, promptTokens, completionTokens }) => {
      await admin.rpc("add_llm_tokens", { p_group_id: groupId, p_source: source, p_prompt: promptTokens, p_completion: completionTokens });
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

/** Tier 1: the group teacher's verified key, inside the teacher's daily cap. Null when unusable. */
async function teacherTier(admin: Admin, group: Group): Promise<TeacherConfig | null> {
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
    // Not marked invalid: a wrong/rotated LLM_KEY_SECRET on one deploy must not break every teacher's key.
    // The teacher sees "re-enter the key" from the connection test. Code only, never data.
    console.warn(`teacher key skipped: ${err.failure}`);
    return null;
  }
  if (!(await bump(admin, group.id, "teacher", row.daily_cap_per_group))) return null;
  const config = withUsage(admin, group.id, {
    source: "teacher",
    baseUrl,
    apiKey,
    models: { smart: [row.model_smart], fast: [row.model_fast], vision: row.model_vision ? [row.model_vision] : [] },
  });
  return { config, ciphertext: row.key_ciphertext };
}

/** Tier 2: the platform key from env, capped per group, per teacher and platform-wide per day. */
async function trialTier(admin: Admin, group: Group): Promise<LlmConfig | null> {
  const cap = trialDailyCap();
  if (cap < 1 || !(await bump(admin, group.id, "trial", cap, trialTeacherDailyCap(), trialGlobalDailyCap()))) return null;
  return withUsage(admin, group.id, envLlmConfig());
}

/**
 * Runs `run` with the first usable tier: teacher key → platform trial → `noAi()` (ROADMAP §2.1).
 * `studentId` (null for teacher-run AI) is checked against the per-student daily share first.
 * A teacher key the provider rejects (401/402/quota) is marked and the request moves down a tier.
 */
export async function withLlm<T>(
  group: Group,
  studentId: string | null,
  run: (llm: LlmConfig) => Promise<T>,
  noAi: () => T | Promise<T>,
): Promise<T> {
  const admin = createAdminClient();
  if (studentId) {
    const { data, error } = await admin.rpc("bump_student_llm_usage", { p_group_id: group.id, p_student_id: studentId, p_cap: studentDailyCap() });
    if (error) throw new Error("bump_student_llm_usage failed");
    if (data !== true) return noAi();
  }
  const teacher = await teacherTier(admin, group);
  if (teacher) {
    try {
      return await run(teacher.config);
    } catch (err) {
      if (!(err instanceof LlmProviderError) || err.source !== "teacher") throw err;
      if (err.failure !== "rejected") {
        await markTeacherKey(admin, group.teacher_id, teacher.ciphertext, err.failure === "invalid_key" ? "invalid" : "quota_exhausted");
      }
    }
  }
  const trial = await trialTier(admin, group);
  if (trial) {
    try {
      return await run(trial);
    } catch (err) {
      if (!(err instanceof LlmProviderError)) throw err;
      console.warn(`platform LLM key failed: ${err.failure}`);
    }
  }
  return noAi();
}
