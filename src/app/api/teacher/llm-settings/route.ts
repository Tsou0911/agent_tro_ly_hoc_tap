import { z } from "zod";
import { checkDb, HttpError, jsonBody, respond, session } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { vi } from "@/lib/i18n/vi";
import { SecretBoxError, sealSecret, secretLast4, teacherKeyContext } from "@/lib/crypto/secret-box";
import { LLM_PRESETS, findPreset, safeLlmBaseUrl } from "@/lib/llm/presets";
import { trialDailyCap } from "@/lib/llm/resolve";

// Columns safe to send to the browser: never the ciphertext, IV or tag.
const PUBLIC_COLUMNS = "preset,base_url,model_smart,model_fast,model_vision,daily_cap_per_group,key_last4,status,verified_at,updated_at";
const model = z.string().trim().min(1).max(200);
const input = z.object({
  preset: z.string().refine((id) => Boolean(findPreset(id))),
  base_url: z.string().trim().max(300).optional(),
  api_key: z.string().trim().min(8, vi.llm.settingsKeyTooShort).max(1024).optional(),
  model_smart: model,
  model_fast: model,
  model_vision: model.nullish(),
  daily_cap_per_group: z.number().int().min(1).max(5000),
}).strict();

function vnDaysAgo(days: number) {
  return new Date(Date.now() + 7 * 3600_000 - days * 86_400_000).toISOString().slice(0, 10);
}

export function GET() {
  return respond(async () => {
    const ctx = await session("teacher");
    const admin = createAdminClient();
    const settings = await admin.from("teacher_llm_settings").select(PUBLIC_COLUMNS).eq("teacher_id", ctx.user.id).maybeSingle();
    checkDb(settings.error);
    // RLS limits llm_usage to this teacher's groups.
    const usage = await ctx.db.from("llm_usage").select("group_id,day,source,calls,prompt_tokens,completion_tokens")
      .gte("day", vnDaysAgo(6)).order("day", { ascending: false });
    checkDb(usage.error);
    return { settings: settings.data, presets: LLM_PRESETS, trial_daily_cap: trialDailyCap(), usage: usage.data ?? [] };
  });
}

export function PUT(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const data = input.parse(await jsonBody(req));
    const preset = findPreset(data.preset)!;
    const baseUrl = safeLlmBaseUrl(preset.baseUrl ?? data.base_url ?? "");
    if (!baseUrl) throw new HttpError(400, vi.llm.settingsBaseUrl);
    const admin = createAdminClient();
    const current = await admin.from("teacher_llm_settings").select("base_url").eq("teacher_id", ctx.user.id).maybeSingle();
    checkDb(current.error);
    // A stored key is only reused for the same host it was saved for.
    if (!data.api_key && (!current.data || current.data.base_url !== baseUrl)) throw new HttpError(400, vi.llm.settingsKeyRequired);
    let sealed: ReturnType<typeof sealSecret> | null = null;
    if (data.api_key) {
      try {
        sealed = sealSecret(data.api_key, teacherKeyContext(ctx.user.id));
      } catch (err) {
        if (err instanceof SecretBoxError && err.failure === "invalid_input") throw new HttpError(400, vi.llm.settingsKeyTooShort);
        throw new HttpError(503, vi.llm.settingsServerSecret);
      }
    }
    const fields = {
      preset: preset.id, base_url: baseUrl,
      model_smart: data.model_smart, model_fast: data.model_fast, model_vision: data.model_vision ?? null,
      daily_cap_per_group: data.daily_cap_per_group, status: "unverified" as const, verified_at: null,
      updated_at: new Date().toISOString(),
    };
    const table = admin.from("teacher_llm_settings");
    const saved = sealed && data.api_key
      ? await table.upsert({
        ...fields, teacher_id: ctx.user.id,
        key_ciphertext: sealed.ciphertext, key_iv: sealed.iv, key_tag: sealed.tag, key_version: sealed.version,
        key_last4: secretLast4(data.api_key),
      }, { onConflict: "teacher_id" }).select(PUBLIC_COLUMNS).single()
      : await table.update(fields).eq("teacher_id", ctx.user.id).select(PUBLIC_COLUMNS).single();
    checkDb(saved.error);
    return { settings: saved.data };
  });
}

export function DELETE() {
  return respond(async () => {
    const ctx = await session("teacher");
    const result = await createAdminClient().from("teacher_llm_settings").delete().eq("teacher_id", ctx.user.id);
    checkDb(result.error);
    return { deleted: true };
  });
}
