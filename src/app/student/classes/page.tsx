import { classContext, openAims } from "@/lib/learning-data";
import { PageIntro } from "@/components/learning/common";
import { AssistantDrawer } from "@/components/learning/assistant-drawer";
import { StudentClassesOverview } from "@/components/learning/student-dashboard";
import { computeClassSummaries } from "@/components/learning/student-dashboard-data";
import { vi } from "@/lib/i18n/vi";
import { withRequestLocale } from "@/lib/i18n/server";

export default async function StudentClassesPage() {
  return withRequestLocale(async () => {
    const { db, groups } = await classContext();
    const { data: { user } } = await db.auth.getUser();
    const groupIds = groups.map((g) => g.id);

    const [testsRes, attemptsRes, materialsRes, completionsRes, aimsRes, lockRes, joinedRes] =
      groupIds.length && user
        ? await Promise.all([
            db.from("tests").select("id,group_id,title,due_date,created_at").in("group_id", groupIds).eq("is_published", true),
            db.from("test_attempts").select("test_id,status,submitted_at").eq("student_id", user.id),
            db.from("materials").select("id,group_id,title,release_at,created_at").in("group_id", groupIds),
            db.from("material_completions").select("material_id,group_id").eq("student_id", user.id).in("group_id", groupIds),
            openAims(db, groupIds, user.id),
            db.rpc("active_test_lock"),
            db.from("memberships").select("group_id,joined_at").eq("student_id", user.id).eq("status", "active"),
          ])
        : [null, null, null, null, null, null, null];

    if (testsRes?.error || attemptsRes?.error || materialsRes?.error || completionsRes?.error || aimsRes?.error || lockRes?.error || joinedRes?.error) {
      throw new Error(vi.studentHome.loadFailed);
    }

    const { classes, urgent } = computeClassSummaries({
      groups,
      tests: testsRes?.data ?? [],
      attempts: attemptsRes?.data ?? [],
      materials: materialsRes?.data ?? [],
      completions: completionsRes?.data ?? [],
      aims: aimsRes?.data ?? [],
      joined: joinedRes?.data ?? [],
    });

    return (
      <main className="learn-page">
        <PageIntro title={vi.workspace.classes}>{vi.studentV2.dashboard.intro}</PageIntro>
        <StudentClassesOverview classes={classes} urgent={urgent} />
        {groups.length > 0 && <AssistantDrawer groups={groups} locked={Boolean(lockRes?.data)} />}
      </main>
    );
  });
}
