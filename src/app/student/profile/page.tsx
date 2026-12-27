import { redirect } from "next/navigation";
import { PageIntro } from "@/components/learning/common";
import { ProfileForm } from "@/components/learning/profile-form";
import { createClient } from "@/lib/supabase/server";
import { vi } from "@/lib/i18n/vi";
import { withRequestLocale } from "@/lib/i18n/server";

export default async function StudentProfilePage() {
  return withRequestLocale(async () => {
    const db = await createClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) redirect("/login");
    const { data: profile, error } = await db.from("profiles").select("full_name,nickname").eq("id", user.id).single();
    if (error) throw new Error(vi.workspace.profileUnavailable);
    return (
      <main className="learn-page">
        <PageIntro title={vi.profile.title}>{vi.profile.intro}</PageIntro>
        <ProfileForm fullName={profile.full_name ?? ""} nickname={profile.nickname ?? ""} email={user.email ?? ""} />
      </main>
    );
  });
}
