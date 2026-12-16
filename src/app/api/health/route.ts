import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

const sameSecret = (given: string, expected: string) =>
  given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));

/**
 * Public liveness: `{status:"ok"}`. `?deep=1` also queries the database and needs
 * `Authorization: Bearer $CRON_SECRET` (Vercel Cron sends it), so strangers cannot load the DB.
 */
export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("deep") !== "1") return Response.json({ status: "ok", service: "LinguaCompanion" });
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !sameSecret(given, secret)) return Response.json({ status: "unauthorized" }, { status: 401 });
  try {
    const { error } = await createAdminClient().from("groups").select("id", { head: true, count: "exact" }).limit(1);
    if (error) throw error;
    return Response.json({ status: "ok", db: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "degraded", db: "error" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
