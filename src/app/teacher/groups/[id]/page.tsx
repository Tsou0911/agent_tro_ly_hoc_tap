import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageIntro } from "@/components/learning/common";
import { ClassTabs } from "@/components/learning/class/class-tabs";
import { GROUP_TAB_KEYS, type GroupTabKey } from "@/components/learning/class/types";
import { Progress } from "@/components/learning/progress";
import { readAll } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { withRequestLocale } from "@/lib/i18n/server";
import { classLanguage } from "@/lib/languages";
import { INACTIVE_DAYS } from "@/lib/progress/early-warning";
import { countBy, lateSubmissions } from "@/lib/progress/overview";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveTab(raw?: string): GroupTabKey {
  const normalized = raw?.trim().toLowerCase();
  if (!normalized) return "members";
  if (normalized === "escalations") return "questions";
  return GROUP_TAB_KEYS.includes(normalized as GroupTabKey)
    ? (normalized as GroupTabKey)
    : "members";
}

export default async function GroupPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  return withRequestLocale(async () => {
  const { id } = await params;
  const { tab } = await searchParams;
  if (!UUID_RE.test(id)) notFound();

  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) redirect("/login");

  const { data: group, error } = await db
    .from("groups")
    .select("id,name,language,join_code,created_at,teacher_id,join_mode,invite_expires_at,locked")
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(vi.groups.errors.groupUnavailable);
  if (!group || group.teacher_id !== user.id) notFound();

  const [aimsRes, filesRes, membersRes, testsRes, escalationsRes, hintsRes, practiceSetsRes] = await Promise.all([
    db.from("aims").select("*").eq("group_id", id).order("end_date", { ascending: false }),
    db
      .from("materials")
      .select("id,title,file_url,file_type,created_at,release_at,prerequisite_id")
      .eq("group_id", id)
      .order("created_at", { ascending: false }),
    db
      .from("memberships")
      .select("student_id,joined_at,status")
      .eq("group_id", id)
      .neq("status", "removed")
      .order("joined_at", { ascending: false }),
    db
      .from("tests")
      .select("id,title,description,due_date,time_limit_mins,is_published,created_at")
      .eq("group_id", id)
      .order("created_at", { ascending: false }),
    readAll((from, to) => db
      .from("escalations")
      .select("id,student_id,question,ai_context,teacher_reply,status,answered_at,created_at")
      .eq("group_id", id)
      .order("created_at", { ascending: false }).order("id").range(from, to)).then((data) => ({ data, error: null })),
    db.from("lesson_hints").select("id,body,material_id,question_id").eq("group_id", id).order("created_at", { ascending: false }),
    db.from("practice_sets").select("material_id,kind,status,items").eq("group_id", id),
  ]);

  if ([aimsRes, filesRes, membersRes, testsRes, escalationsRes, hintsRes, practiceSetsRes].some((q) => q.error)) {
    throw new Error(vi.groups.errors.groupDataUnavailable);
  }

  const aims = aimsRes.data ?? [];
  const files = filesRes.data ?? [];
  const memberships = membersRes.data ?? [];
  const tests = testsRes.data ?? [];
  const escalations = escalationsRes.data ?? [];

  const profileIds = Array.from(
    new Set([
      ...memberships.map((m) => m.student_id),
      ...escalations.map((e) => e.student_id),
    ]),
  );

  const testIds = tests.map((t) => t.id);
  const paths = files.map((f) => f.file_url);

  const [profilesRes, chunkCounts, signedUrlsRes, questions, attempts] = await Promise.all([
    profileIds.length
      ? db.from("profiles").select("id,full_name,nickname").in("id", profileIds)
      : Promise.resolve({ data: [], error: null }),
    Promise.all(
      files.map((f) =>
        db
          .from("material_chunks")
          .select("id", { count: "exact", head: true })
          .eq("material_id", f.id),
      ),
    ),
    paths.length
      ? db.storage.from("materials").createSignedUrls(paths, 3600)
      : Promise.resolve({ data: null, error: null }),
    testIds.length
      ? readAll((from, to) => db.from("test_questions").select("id,test_id,prompt,order_index").in("test_id", testIds).order("order_index").order("id").range(from, to))
      : [],
    testIds.length
      ? readAll((from, to) => db.from("test_attempts").select("test_id,student_id").in("test_id", testIds).order("id").range(from, to))
      : [],
  ]);

  if (profilesRes.error) {
    throw new Error(vi.groups.errors.studentsUnavailable);
  }
  if (chunkCounts.some((c) => c.error)) {
    throw new Error(vi.groups.errors.groupDataUnavailable);
  }

  const profileNames = new Map(
    (profilesRes.data ?? []).map((p) => [p.id, p.full_name || vi.teacherGroups.unnamedStudent]),
  );

  const nicknames = new Map((profilesRes.data ?? []).map((p) => [p.id, p.nickname]));
  const memberItems = memberships.map((m) => ({
    id: m.student_id,
    name: profileNames.get(m.student_id) || vi.teacherGroups.unnamedStudent,
    nickname: nicknames.get(m.student_id) ?? null,
    joined_at: m.joined_at,
    status: m.status === "pending" ? ("pending" as const) : ("active" as const),
  }));
  const activeMembers = memberItems.filter((m) => m.status === "active");

  const signedByPath = new Map(
    (signedUrlsRes.data ?? [])
      .filter((item): item is typeof item & { path: string } => Boolean(item.path))
      .map((item) => [item.path, item.signedUrl]),
  );

  const setSummaryByMaterial = new Map<string, { questionsCount: number; questionsStatus: "draft" | "published" | null; keywordsCount: number; keywordsStatus: "draft" | "published" | null }>();
  for (const row of practiceSetsRes.data ?? []) {
    const entry = setSummaryByMaterial.get(row.material_id) ?? {
      questionsCount: 0,
      questionsStatus: null,
      keywordsCount: 0,
      keywordsStatus: null,
    };
    const count = Array.isArray(row.items) ? row.items.length : 0;
    if (row.kind === "questions") {
      entry.questionsCount = count;
      entry.questionsStatus = row.status;
    } else {
      entry.keywordsCount = count;
      entry.keywordsStatus = row.status;
    }
    setSummaryByMaterial.set(row.material_id, entry);
  }

  const materialItems = files.map((f, index) => ({
    id: f.id,
    title: f.title,
    file_type: f.file_type,
    created_at: f.created_at,
    signedUrl: signedByPath.get(f.file_url) ?? signedUrlsRes.data?.[index]?.signedUrl ?? null,
    chunkCount: chunkCounts[index]?.count ?? 0,
    release_at: f.release_at,
    prerequisite_id: f.prerequisite_id,
    practiceSets: setSummaryByMaterial.get(f.id),
  }));

  const questionCounts = new Map<string, number>();
  for (const row of questions) {
    questionCounts.set(row.test_id, (questionCounts.get(row.test_id) ?? 0) + 1);
  }

  // Hint targets: grouped by test, prompts cut here so the page does not carry every question in full.
  const hintQuestions = tests.flatMap((test) => questions.filter((q) => q.test_id === test.id)
    .map((q, i) => ({ id: q.id, label: vi.hints.question(test.title, i + 1, q.prompt.replace(/\s+/g, " ").slice(0, 80)) })));

  const submissionCounts = new Map<string, number>();
  for (const row of attempts) {
    submissionCounts.set(row.test_id, (submissionCounts.get(row.test_id) ?? 0) + 1);
  }

  const testItems = tests.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    due_date: t.due_date,
    time_limit_mins: t.time_limit_mins,
    is_published: t.is_published,
    questionCount: questionCounts.get(t.id) ?? 0,
    submissionCount: submissionCounts.get(t.id) ?? 0,
  }));

  const sortedEscalations = [...escalations]
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === "open" ? -1 : 1;
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    })
    .map((e) => ({
      id: e.id,
      studentName: profileNames.get(e.student_id) || vi.teacherGroups.unnamedStudent,
      question: e.question,
      ai_context: e.ai_context,
      teacher_reply: e.teacher_reply,
      status: e.status,
      created_at: e.created_at,
      answered_at: e.answered_at,
    }));

  const openEscalationCount = sortedEscalations.filter((e) => e.status === "open").length;
  const studentList = activeMembers.map((m) => ({ id: m.id, name: m.name }));
  // M8-13: inputs for the early-warning box (activity in the last 3 days, published tests past due without a submission).
  const recent = await readAll((from, to) => db.from("activity_events").select("student_id").eq("group_id", id)
    .gte("created_at", new Date(Date.now() - INACTIVE_DAYS * 86_400_000).toISOString()).order("id").range(from, to));
  const pastDue = tests.filter((t) => t.is_published && t.due_date && Date.parse(t.due_date) < Date.now());
  const early = {
    joinedAt: new Map(activeMembers.map((m) => [m.id, m.joined_at])),
    activeIds: new Set(recent.map((e) => e.student_id)),
    lateCounts: countBy(
      lateSubmissions(pastDue.map((t) => ({ ...t, group_id: id })), activeMembers.map((m) => ({ group_id: id, student_id: m.id, joined_at: m.joined_at })), attempts),
      (row) => row.studentId,
    ),
  };

  return (
    <main className="learn-page">
      <Link className="learn-link" href="/teacher">
        {vi.teacherGroups.classesLink}
      </Link>
      <PageIntro title={group.name}>
        {classLanguage(group.language)} · {vi.groups.classCode} {group.join_code} · {vi.teacherGroups.studentsSuffix(activeMembers.length)}
      </PageIntro>

      <ClassTabs
        groupId={id}
        joinCode={group.join_code}
        initialTab={resolveTab(tab)}
        nowIso={new Date().toISOString()}
        members={memberItems}
        settings={{ join_mode: group.join_mode, invite_expires_at: group.invite_expires_at, locked: group.locked }}
        aims={aims}
        materials={materialItems}
        tests={testItems}
        escalations={sortedEscalations}
        openEscalationCount={openEscalationCount}
        hints={hintsRes.data ?? []}
        questions={hintQuestions}
        progressPanel={<Progress aims={aims} students={studentList} early={early} />}
      />
    </main>
  );
  });
}
