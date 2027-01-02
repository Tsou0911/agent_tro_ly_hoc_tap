import { createClient } from "@/lib/supabase/server";
import { PageIntro } from "@/components/learning/common";
import { SelfLearnWorkspace } from "@/components/learning/self-learn/self-learn-workspace";
import { vi } from "@/lib/i18n/vi";
import { withRequestLocale } from "@/lib/i18n/server";

export default async function StudentSelfLearnPage() {
  return withRequestLocale(async () => {
    const db = await createClient();
    const lockRes = await db.rpc("active_test_lock");
    const locked = Boolean(lockRes.data);
    const { data: { user } } = await db.auth.getUser();

    return (
      <main className="learn-page">
        <PageIntro title={vi.selfLearn.title}>{vi.selfLearn.intro}</PageIntro>
        <SelfLearnWorkspace userId={user?.id ?? ""} initialLocked={locked} />
      </main>
    );
  });
}
