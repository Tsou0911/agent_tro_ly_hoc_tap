import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { joinDestination, roleDestination } from "@/lib/auth-path";
import { configured } from "@/lib/supabase/config";

/**
 * Relative Location: the browser stays on the host it came from. request.url may name another host
 * (next dev reports localhost for 127.0.0.1), and the session cookie would be lost there.
 */
const redirectTo = (path: string) => new Response(null, { status: 307, headers: { Location: path } });

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const next = joinDestination(query.get("next"));
  const code = query.get("code");
  if (code && configured()) {
    const db = await createClient();
    const {data, error} = await db.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      const {data: profile} = await db.from("profiles").select("role").eq("id", data.user.id).single();
      if (profile) return redirectTo(roleDestination(profile.role, next));
    }
  }
  const login = new URLSearchParams({ confirm: "retry" });
  if (next) login.set("next", next);
  return redirectTo("/login?" + login);
}
