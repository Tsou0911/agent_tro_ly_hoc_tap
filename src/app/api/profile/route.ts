import { z } from "zod";
import { checkDb, jsonBody, requireNoActiveTest, respond, session } from "@/lib/api";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

// No control characters or text-direction overrides: they can make one name look like another.
const line = z.string().trim().regex(/^[^\p{Cc}\u202a-\u202e\u2066-\u2069]*$/u);
const input = z.object({ full_name: line.min(1).max(100).regex(/\p{L}/u), nickname: line.max(50) }).strict();

/** The student's own names. Teachers always see full_name; the nickname never replaces it. */
export function PUT(req: Request) {
  return respond(async () => {
    const ctx = await session("student");
    enforceRateLimit(`profile:${ctx.user.id}`, { limit: 10 });
    const { full_name, nickname } = input.parse(await jsonBody(req));
    await requireNoActiveTest(ctx);
    const names = { full_name, nickname: nickname || null };
    const saved = await createAdminClient().from("profiles").update(names).eq("id", ctx.user.id).select("id").single();
    checkDb(saved.error);
    return names;
  });
}
