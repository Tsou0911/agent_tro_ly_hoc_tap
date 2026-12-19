import { isCronRequest } from "@/lib/cron";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;
const REMOVE_BATCH = 100;

/**
 * M8-14: daily cron (vercel.json). run_retention finalizes abandoned exams and deletes old telemetry and Mewmew chats; recordings older
 * than a year are removed here through the Storage API. Only Vercel Cron (CRON_SECRET) may call it.
 */
export async function GET(req: Request) {
  if (!isCronRequest(req)) return Response.json({ status: "unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  const run = await admin.rpc("run_retention");
  if (run.error || !run.data) return Response.json({ status: "error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  const names = run.data.old_recordings;
  let removed = 0;
  for (let i = 0; i < names.length; i += REMOVE_BATCH) {
    const batch = names.slice(i, i + REMOVE_BATCH);
    const result = await admin.storage.from("exam-recordings").remove(batch);
    if (!result.error) removed += batch.length;
  }
  return Response.json(
    { status: "ok", finalized: run.data.finalized, events_deleted: run.data.events_deleted, mewmew_deleted: run.data.mewmew_deleted, recordings_removed: removed },
    { headers: { "Cache-Control": "no-store" } },
  );
}
