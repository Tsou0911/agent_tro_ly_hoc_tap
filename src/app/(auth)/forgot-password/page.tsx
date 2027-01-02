import { PasswordReset } from "@/components/password-reset";
import { vi } from "@/lib/i18n/vi";
import { withRequestLocale } from "@/lib/i18n/server";
export const generateMetadata=()=>withRequestLocale(async()=>({title:vi.auth.forgotHeading}));
export default async function ForgotPassword({searchParams}:{searchParams:Promise<{retry?:string}>}) {
  return <PasswordReset step="email" retry={(await searchParams).retry==="1"}/>;
}
