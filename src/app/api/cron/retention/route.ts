import { dbFailure, reportFailure } from "@/lib/api";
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
  try {
    const admin = createAdminClient();
    const run = await admin.rpc("run_retention");
    if (run.error || !run.data) {
      await reportFailure(run.error ? dbFailure(run.error) : new Error("run_retention returned no data"));
      return Response.json({ status: "error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
    }
    const names = run.data.old_recordings;
    let removed = 0;
    let removeError: Error | null = null;
    for (let i = 0; i < names.length; i += REMOVE_BATCH) {
      const batch = names.slice(i, i + REMOVE_BATCH);
      const result = await admin.storage.from("exam-recordings").remove(batch);
      if (result.error) removeError ??= result.error;
      else removed += batch.length;
    }
    // One report per run: up to 10 batches can fail for the same reason.
    if (removeError) await reportFailure(removeError);
    return Response.json(
      { status: "ok", finalized: run.data.finalized, events_deleted: run.data.events_deleted, mewmew_deleted: run.data.mewmew_deleted, recordings_removed: removed },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    await reportFailure(err);
    throw err;
  }
}
