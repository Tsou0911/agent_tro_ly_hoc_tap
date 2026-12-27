import "server-only";
import { checkDb, HttpError } from "../api";
import { vi } from "../i18n/vi";
import { createAdminClient } from "../supabase/admin";

// shortcut: fixed caps for the free first phase; make them env values like the LLM caps once a class needs more.
const TEACHER_DAILY = 30;
const PLATFORM_DAILY = 200;

/** Counts one audio file a teacher sends to the platform's speech-to-text; 429 once today's budget is used. */
export async function requireSttBudget(teacherId: string) {
  const { data, error } = await createAdminClient().rpc("bump_stt_upload", {
    p_teacher_id: teacherId, p_cap: TEACHER_DAILY, p_global_cap: PLATFORM_DAILY,
  });
  checkDb(error);
  if (!data) throw new HttpError(429, vi.serverErrors.sttDailyLimit, "STT_DAILY_LIMIT");
}
