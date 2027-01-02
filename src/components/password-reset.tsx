"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { regexes } from "zod/v4/core";
import { Brand } from "./brand";
import { Button } from "./ui/button";
import { createClient } from "@/lib/supabase/client";
import { configured } from "@/lib/supabase/config";
import { RESET_PATH } from "@/lib/auth-path";
import { vi } from "@/lib/i18n/vi";
import { LanguageSwitcher } from "@/lib/i18n/client";

const t = vi.auth;

/** step "email" sends the link; step "password" runs in the session that /auth/callback opened from it. */
export function PasswordReset({ step, retry = false }: { step: "email" | "password"; retry?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState(retry ? t.resetLinkInvalid : "");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get(step));
    setMessage("");
    if (!configured()) { setMessage(t.setupSupabase); return; }
    if (step === "email" && !regexes.email.test(value.trim())) { setMessage(t.invalidEmail); return; }
    setBusy(true);
    try {
      const { auth } = createClient();
      if (step === "email") {
        const callback = new URL("/auth/callback", window.location.origin);
        callback.searchParams.set("next", RESET_PATH);
        const { error } = await auth.resetPasswordForEmail(value.trim(), { redirectTo: callback.toString() });
        // Any answer from the server looks the same: only an existing account gets "too many emails" (429).
        const offline = error && !error.status;
        setMessage(offline ? t.connectionFailed : t.resetSent);
        // Another request breaks the link already sent, and Supabase refuses it within 60 seconds by default.
        if (!offline) { setSent(true); setTimeout(() => setSent(false), 60_000); }
        return;
      }
      const { error } = await auth.updateUser({ password: value });
      if (error) {
        setMessage(error.name === "AuthSessionMissingError" ? t.resetLinkInvalid : t.passwordRejected);
        return;
      }
      await auth.signOut({ scope: "others" }); // whoever knew the old password is out
      router.replace("/login"); // the proxy sends a signed-in user on to their role's home
      router.refresh();
    } catch { setMessage(t.connectionFailed); }
    finally { setBusy(false); }
  }

  const email = step === "email";
  return <main className="auth-screen"><div className="auth-brand"><Brand/><LanguageSwitcher compact/></div><section className="auth-card">
    <h1>{email ? t.forgotHeading : t.newPasswordHeading}</h1><p>{email ? t.forgotIntro : t.newPasswordIntro}</p>
    <form method="post" onSubmit={submit} className="stack">
      {email
        ? <label>{t.email}<input className="field" name="email" type="email" autoComplete="email" required/></label>
        : <label>{t.newPassword}<small>{t.minimumPassword}</small><input className="field" name="password" type="password" autoComplete="new-password" minLength={8} required/></label>}
      <Button disabled={busy || sent} type="submit">{busy && <LoaderCircle className="animate-spin" size={16}/>} {email ? t.sendReset : t.savePassword}</Button>
      {message && <p className="notice" role="status">{message}</p>}
    </form>
    <div className="auth-alt"><Link href={email ? "/login" : "/forgot-password"}>{email ? t.loginAction : t.resendReset}</Link></div>
  </section></main>;
}
