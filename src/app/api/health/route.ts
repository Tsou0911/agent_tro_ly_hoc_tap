import { dbFailure, reportFailure } from "@/lib/api";
import { isCronRequest } from "@/lib/cron";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Public liveness: `{status:"ok"}`. `?deep=1` also queries the database and needs
 * `Authorization: Bearer $CRON_SECRET` (Vercel Cron sends it), so strangers cannot load the DB.
 */
export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("deep") !== "1") return Response.json({ status: "ok", service: "LinguaCompanion" });
  if (!isCronRequest(req)) return Response.json({ status: "unauthorized" }, { status: 401 });
  try {
    // service_role has no SELECT on groups (schema.sql grants), so probe a table it can read.
    const { error, status } = await createAdminClient().from("materials").select("id", { head: true, count: "exact" }).limit(1);
    // A HEAD request has no error body, so its message is empty.
    if (error) throw dbFailure({ code: error.code, message: error.message || `HTTP ${status}` });
    return Response.json({ status: "ok", db: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    await reportFailure(err);
    return Response.json({ status: "degraded", db: "error" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
