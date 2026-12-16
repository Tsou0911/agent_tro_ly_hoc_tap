import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkDb } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";

// Columns safe to send to the browser: never the ciphertext, IV or tag.
export const PUBLIC_LLM_COLUMNS = "preset,base_url,model_smart,model_fast,model_vision,daily_cap_per_group,key_last4,status,verified_at,updated_at";

const vnDaysAgo = (days: number) => new Date(Date.now() + 7 * 3600_000 - days * 86_400_000).toISOString().slice(0, 10);

/** The teacher's saved connection (no key material) and 7 days of usage for their groups (RLS-limited). */
export async function loadLlmSettings(teacherId: string, db: SupabaseClient<Database>) {
  const [settings, usage] = await Promise.all([
    createAdminClient().from("teacher_llm_settings").select(PUBLIC_LLM_COLUMNS).eq("teacher_id", teacherId).maybeSingle(),
    db.from("llm_usage").select("group_id,day,source,calls,prompt_tokens,completion_tokens").gte("day", vnDaysAgo(6)).order("day", { ascending: false }),
  ]);
  checkDb(settings.error);
  checkDb(usage.error);
  return { settings: settings.data, usage: usage.data ?? [] };
}
export type LlmSettingsView = Awaited<ReturnType<typeof loadLlmSettings>>;
