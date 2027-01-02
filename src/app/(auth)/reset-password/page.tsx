import { redirect } from "next/navigation";
import { PasswordReset } from "@/components/password-reset";
import { vi } from "@/lib/i18n/vi";
import { withRequestLocale } from "@/lib/i18n/server";
import { configured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

const LINK_SESSION_S = 60 * 60;
export const generateMetadata=()=>withRequestLocale(async()=>({title:vi.auth.newPasswordHeading}));

/** Only in a session a reset link opened within the hour: not on a computer someone left signed in. */
export default async function ResetPassword() {
  const claims = configured() ? (await (await createClient()).auth.getClaims()).data?.claims : null;
  const now = Math.floor(new Date().getTime() / 1000);
  const fromLink = claims?.amr?.some((entry) => typeof entry === "object" && entry.method === "recovery" && now - entry.timestamp < LINK_SESSION_S);
  if (!fromLink) redirect("/forgot-password?retry=1");
  return <PasswordReset step="password"/>;
}
