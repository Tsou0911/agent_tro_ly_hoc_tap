import { checkDb, type Session } from "../../api";
import type { Database } from "../../../types/database";
import { retrieve } from "../../rag/retriever";
import { pickPractice, type PracticePick } from "../../progress/adaptive";

export type ObservedChunk = { id: string; title: string; chunk_index: number; content: string };
export type Observation = { tool: "search"; query: string; chunks: ObservedChunk[] };

/** Agent `search` tool: ranked chunks from retrieve() with their material titles. */
export async function runSearch(ctx: Session, groupId: string, query: string): Promise<Observation> {
  const chunks = await retrieve(ctx, groupId, query);
  if (chunks.length === 0) return { tool: "search", query, chunks: [] };
  const materials = await ctx.db
    .from("materials")
    .select("id,title")
    .eq("group_id", groupId)
    .in("id", [...new Set(chunks.map((chunk) => chunk.material_id))]);
  checkDb(materials.error);
  const titles = new Map((materials.data ?? []).map((m) => [m.id, m.title]));
  return {
    tool: "search",
    query,
    chunks: chunks.map(({ id, material_id, chunk_index, content }) => ({
      id, title: titles.get(material_id) ?? "", chunk_index, content,
    })),
  };
}

export type PracticeMode = "listening" | "speaking" | "writing";
export type ProgressAimData = {
  title: string; cadence: string; period_start: string; period_end: string; percent: number
  periods_done: number; periods_elapsed: number; streak: number
  missing: Partial<Record<"tests" | "listening" | "writing" | "speaking_mins", number>>
};
/** Cards are built by code from tool data, never written by the LLM (C-25). */
export type Card =
  | { kind: "practice"; mode: PracticeMode; topic: string; href: string }
  | { kind: "progress"; aims: ProgressAimData[] };
export type ProgressObservation = {
  tool: "get_my_progress"; source_id: "data:progress"; aims: ProgressAimData[]
  weakest_skill: string | null; suggested_practice: PracticePick; graded_attempts: { id: string; test_title: string; submitted_at: string }[]
};
export type ReviewObservation =
  | { tool: "get_test_review"; source_id: string; test_title: string
      items: Database["public"]["Functions"]["my_test_review"]["Returns"] }
  | { tool: "get_test_review"; attempt_id: string; error: "not_available" };

/** Read-only: the caller's current aim periods (what is still missing), weakest skill and reviewable attempts. */
export async function getMyProgress(ctx: Session, groupId: string): Promise<ProgressObservation> {
  const [progress, aims, mastery, tests, suggested] = await Promise.all([
    ctx.db.rpc("group_aim_progress", { p_group_id: groupId }),
    ctx.db.from("aims").select("id,title,cadence,target_tests,target_listening,target_writing,target_speaking_mins").eq("group_id", groupId),
    ctx.db.from("skill_mastery").select("skill,mastery_prob").eq("group_id", groupId).eq("student_id", ctx.user.id),
    ctx.db.from("tests").select("id,title").eq("group_id", groupId).lte("due_date", new Date().toISOString()),
    getPracticePick(ctx, groupId),
  ]);
  for (const result of [progress, aims, mastery, tests]) checkDb(result.error);
  const attempts = tests.data?.length
    ? await ctx.db.from("test_attempts").select("id,test_id,submitted_at").eq("student_id", ctx.user.id)
      .eq("status", "graded").in("test_id", tests.data.map((t) => t.id)).order("submitted_at", { ascending: false }).limit(10)
    : { data: [], error: null };
  checkDb(attempts.error);
  const mine = (progress.data ?? []).filter((row) => row.student_id === ctx.user.id);
  const gap = (target: number, done: number) => (target > 0 && done < target ? Math.round((target - done) * 10) / 10 : undefined);
  const weakest = [...(mastery.data ?? [])].sort((a, b) => a.mastery_prob - b.mastery_prob)[0];
  return {
    tool: "get_my_progress",
    source_id: "data:progress",
    aims: mine.flatMap((row) => {
      const aim = aims.data?.find((a) => a.id === row.aim_id);
      if (!aim) return [];
      const missing = Object.fromEntries(Object.entries({
        tests: gap(aim.target_tests, row.tests),
        listening: gap(aim.target_listening, row.listening),
        writing: gap(aim.target_writing, row.writing),
        speaking_mins: gap(aim.target_speaking_mins, Number(row.speaking_mins)),
      }).filter(([, value]) => value !== undefined));
      return [{
        title: aim.title, cadence: aim.cadence, period_start: row.period_start, period_end: row.period_end,
        percent: Number(row.percent), periods_done: row.periods_done, periods_elapsed: row.periods_elapsed, streak: row.streak, missing,
      }];
    }),
    weakest_skill: weakest?.skill ?? null,
    suggested_practice: suggested,
    graded_attempts: (attempts.data ?? []).map((a) => ({
      id: a.id, test_title: tests.data?.find((t) => t.id === a.test_id)?.title ?? "", submitted_at: a.submitted_at,
    })),
  };
}

/** Read-only: the caller's own graded, past-due attempt via my_test_review (no answer key). */
export async function getTestReview(ctx: Session, attemptId: string): Promise<ReviewObservation> {
  const review = await ctx.db.rpc("my_test_review", { p_attempt_id: attemptId });
  if (review.error) return { tool: "get_test_review", attempt_id: attemptId, error: "not_available" };
  const attempt = await ctx.db.from("test_attempts").select("tests(title)").eq("id", attemptId).maybeSingle();
  checkDb(attempt.error);
  return {
    tool: "get_test_review",
    source_id: `data:attempt:${attemptId}`,
    test_title: attempt.data?.tests?.title ?? "",
    items: review.data ?? [],
  };
}

/** Read-only (C-35): the caller's next adaptive practice from own mastery, recent sessions and active aims. */
export async function getPracticePick(ctx: Session, groupId: string): Promise<PracticePick> {
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); // Asia/Ho_Chi_Minh date
  const [mastery, sessions, aims] = await Promise.all([
    ctx.db.from("skill_mastery").select("skill,mastery_prob").eq("group_id", groupId).eq("student_id", ctx.user.id),
    ctx.db.from("practice_sessions").select("mode,created_at").eq("group_id", groupId).eq("student_id", ctx.user.id)
      .order("created_at", { ascending: false }).limit(50),
    ctx.db.from("aims").select("title,target_listening,target_writing,target_speaking_mins").eq("group_id", groupId)
      .lte("start_date", today).gte("end_date", today).order("created_at"),
  ]);
  for (const result of [mastery, sessions, aims]) checkDb(result.error);
  return pickPractice(mastery.data ?? [], sessions.data ?? [], aims.data ?? []);
}

/** Builds a practice card; writes nothing. */
export function suggestPractice(groupId: string, mode: PracticeMode, topic: string): Card {
  const query = new URLSearchParams({ group: groupId, mode, topic });
  return { kind: "practice", mode, topic, href: `/student/practice?${query}` };
}
