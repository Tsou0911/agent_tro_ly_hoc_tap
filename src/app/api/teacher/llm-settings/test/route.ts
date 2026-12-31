import { z } from "zod";
import { checkDb, HttpError, respond, session } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { vi } from "@/lib/i18n/vi";
import { SecretBoxError, openSecret, teacherKeyContext } from "@/lib/crypto/secret-box";
import { complete, completeJson, LlmProviderError } from "@/lib/llm/client";
import { safeLlmBaseUrl } from "@/lib/llm/presets";
import { enforceRateLimit } from "@/lib/rate-limit";

export const maxDuration = 60;

/** Sends one chat and one JSON request with the saved key (ROADMAP §2.5) and records the result as the key status. */
export function POST() {
  return respond(async () => {
    const ctx = await session("teacher");
    enforceRateLimit(`llm-test:${ctx.user.id}`, { limit: 5 });
    const admin = createAdminClient();
    const found = await admin.from("teacher_llm_settings").select("*").eq("teacher_id", ctx.user.id).maybeSingle();
    checkDb(found.error);
    const row = found.data;
    if (!row) throw new HttpError(404, vi.llm.settingsMissing);
    // Re-check in case LLM_ALLOWED_HOSTS shrank since the row was saved.
    const baseUrl = safeLlmBaseUrl(row.base_url);
    if (!baseUrl) throw new HttpError(400, vi.llm.settingsBaseUrl);
    let apiKey: string;
    try {
      apiKey = openSecret({ ciphertext: row.key_ciphertext, iv: row.key_iv, tag: row.key_tag, version: row.key_version },
        teacherKeyContext(ctx.user.id));
    } catch (err) {
      if (err instanceof SecretBoxError && (err.failure === "missing_secret" || err.failure === "bad_secret")) {
        throw new HttpError(503, vi.llm.settingsServerSecret);
      }
      throw new HttpError(400, vi.llm.settingsKeyUnreadable);
    }
    const config = {
      source: "teacher" as const, baseUrl, apiKey,
      models: { smart: [row.model_smart], fast: [row.model_fast], vision: row.model_vision ? [row.model_vision] : [] },
    };
    let status: "ok" | "invalid" | "quota_exhausted" = "ok";
    try {
      await complete(config, "FAST", [{ role: "user", content: "Reply with the single word: ok" }]);
      // Without the fallback to the FAST model, which would hide a wrong SMART name.
      await completeJson({ ...config, models: { ...config.models, fast: [] } }, "SMART", [{ role: "user", content: 'Return exactly this JSON object: {"ok": true}' }], z.object({ ok: z.boolean() }));
    } catch (err) {
      if (!(err instanceof LlmProviderError)) {
        // Wrong model name, busy provider or unreadable JSON: report it, keep the stored status.
        if (err instanceof HttpError) return { ok: false, status: row.status, verified_at: row.verified_at, error: err.message };
        throw err;
      }
      status = err.failure === "quota_exhausted" ? "quota_exhausted" : "invalid";
    }
    const saved = await admin.from("teacher_llm_settings")
      .update({ status, ...(status === "ok" && { verified_at: new Date().toISOString() }) })
      // Only the key that was tested: a key saved meanwhile stays unverified.
      .eq("teacher_id", ctx.user.id).eq("key_ciphertext", row.key_ciphertext).select("status,verified_at").maybeSingle();
    checkDb(saved.error);
    const error = status === "ok" ? null : status === "invalid" ? vi.llm.settingsTestInvalid : vi.llm.settingsTestQuota;
    return { ok: status === "ok", status: saved.data?.status ?? "unverified", verified_at: saved.data?.verified_at ?? null, error };
  });
}
