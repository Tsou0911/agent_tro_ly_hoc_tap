import "server-only";
import { createAdminClient } from "../supabase/admin";
import { SecretBoxError, openSecret, teacherKeyContext } from "../crypto/secret-box";
import { envLlmConfig, LlmProviderError, type LlmConfig, type LlmSource } from "./client";

type Group = { id: string; teacher_id: string };
type Admin = ReturnType<typeof createAdminClient>;

const DEFAULT_TRIAL_CAP = 50;

/** LLM_TRIAL_DAILY_CAP: platform-key calls per group per day; 0 turns the trial tier off. */
export function trialDailyCap(): number {
  const raw = process.env.LLM_TRIAL_DAILY_CAP?.trim();
  if (!raw) return DEFAULT_TRIAL_CAP;
  const cap = Number(raw);
  return Number.isInteger(cap) && cap >= 0 ? cap : DEFAULT_TRIAL_CAP;
}

async function bump(admin: Admin, groupId: string, source: LlmSource, cap: number) {
  const { data, error } = await admin.rpc("bump_llm_usage", { p_group_id: groupId, p_source: source, p_cap: cap });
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

async function markTeacherKey(admin: Admin, teacherId: string, status: "invalid" | "quota_exhausted") {
  await admin.from("teacher_llm_settings").update({ status, updated_at: new Date().toISOString() }).eq("teacher_id", teacherId);
}

/** Tier 1: the group teacher's verified key, inside the teacher's daily cap. Null when unusable. */
async function teacherTier(admin: Admin, group: Group): Promise<LlmConfig | null> {
  const { data: row, error } = await admin.from("teacher_llm_settings").select("*").eq("teacher_id", group.teacher_id).maybeSingle();
  if (error) throw new Error("teacher_llm_settings read failed");
  if (!row || row.status !== "ok") return null;
  if (!(await bump(admin, group.id, "teacher", row.daily_cap_per_group))) return null;
  let apiKey: string;
  try {
    apiKey = openSecret(
      { ciphertext: row.key_ciphertext, iv: row.key_iv, tag: row.key_tag, version: row.key_version },
      teacherKeyContext(group.teacher_id),
    );
  } catch (err) {
    // A missing/bad server secret is our misconfiguration, not the teacher's key.
    if (err instanceof SecretBoxError && (err.failure === "version_mismatch" || err.failure === "decrypt_failed")) {
      await markTeacherKey(admin, group.teacher_id, "invalid");
    }
    return null;
  }
  return withUsage(admin, group.id, {
    source: "teacher",
    baseUrl: row.base_url,
    apiKey,
    models: { smart: [row.model_smart], fast: [row.model_fast], vision: row.model_vision ? [row.model_vision] : [] },
  });
}

/** Tier 2: the platform key from env, capped per group per day. */
async function trialTier(admin: Admin, group: Group): Promise<LlmConfig | null> {
  const cap = trialDailyCap();
  if (cap < 1 || !(await bump(admin, group.id, "trial", cap))) return null;
  return withUsage(admin, group.id, envLlmConfig());
}

/**
 * Runs `run` with the first usable tier: teacher key → platform trial → `noAi()` (ROADMAP §2.1).
 * A teacher key the provider rejects is marked invalid/quota_exhausted and the request moves down a tier.
 * Each tier attempt counts one call against that tier's daily cap.
 */
export async function withLlm<T>(group: Group, run: (llm: LlmConfig) => Promise<T>, noAi: () => T | Promise<T>): Promise<T> {
  const admin = createAdminClient();
  const teacher = await teacherTier(admin, group);
  if (teacher) {
    try {
      return await run(teacher);
    } catch (err) {
      if (!(err instanceof LlmProviderError) || err.source !== "teacher") throw err;
      await markTeacherKey(admin, group.teacher_id, err.failure === "invalid_key" ? "invalid" : "quota_exhausted");
    }
  }
  const trial = await trialTier(admin, group);
  if (trial) {
    try {
      return await run(trial);
    } catch (err) {
      if (!(err instanceof LlmProviderError)) throw err;
      // The platform key itself is broken; degrade instead of failing the student.
    }
  }
  return noAi();
}
