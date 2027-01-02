import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireGroup, respond, session } from "@/lib/api";
import { vi } from "@/lib/i18n/vi";
import { draftReply, excerptDraft, groupQuestions, MAX_GROUPED } from "@/lib/ai/teacher/escalation-assist";
import { withLlm } from "@/lib/llm/resolve";
import { retrieve } from "@/lib/rag/retriever";
import { enforceRateLimit } from "@/lib/rate-limit";

// A draft is up to 2 SMART calls (JSON retry) with a 30 s timeout each; every call is cut at BUDGET_MS.
export const maxDuration = 60;
const BUDGET_MS = 50_000;

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("draft"), escalation_id: z.string().uuid() }).strict(),
  z.object({ action: z.literal("group"), group_id: z.string().uuid() }).strict(),
]);

/** Teacher assistant for escalated questions (C-27). Read-only: replies are still sent by the teacher via PATCH /api/escalations. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const data = input.parse(await jsonBody(req));
    const deadlineAt = Date.now() + BUDGET_MS;

    if (data.action === "draft") {
      const found = await ctx.db.from("escalations").select("group_id,question,student_id").eq("id", data.escalation_id).maybeSingle();
      checkDb(found.error);
      if (!found.data) throw new HttpError(404, vi.api.notFound);
      const { group_id, question, student_id } = found.data;
      const group = await requireGroup(ctx, group_id);
      enforceRateLimit(`teacher-assist:${ctx.user.id}`, { limit: 6, windowMs: 60_000 });
      // Rule 14: the teacher sees every material, the student who gets this reply only the released ones.
      const [materials, finished] = await Promise.all([
        ctx.db.from("materials").select("id,release_at,prerequisite_id").eq("group_id", group.id),
        ctx.db.from("material_completions").select("material_id").eq("student_id", student_id),
      ]);
      checkDb(materials.error ?? finished.error);
      const done = new Set((finished.data ?? []).map((c) => c.material_id));
      const open = new Set((materials.data ?? []).filter((m) => (!m.release_at || Date.parse(m.release_at) <= Date.now())
        && (!m.prerequisite_id || done.has(m.prerequisite_id))).map((m) => m.id));
      const first = await retrieve(ctx, group.id, question);
      let chunks = first.filter((c) => open.has(c.material_id));
      // The best passages may all be in unreleased materials: look once more behind them.
      if (!chunks.length && first.length) chunks = (await retrieve(ctx, group.id, question, { seen: first.map((c) => c.id) })).filter((c) => open.has(c.material_id));
      return withLlm(group, null,
        (llm) => draftReply(ctx, { ...llm, deadlineAt }, group.id, question, chunks),
        () => excerptDraft(ctx, group.id, chunks));
    }

    const group = await requireGroup(ctx, data.group_id);
    enforceRateLimit(`teacher-assist:${ctx.user.id}`, { limit: 6, windowMs: 60_000 });
    const open = await ctx.db.from("escalations").select("id,question").eq("group_id", group.id).eq("status", "open")
      .order("created_at", { ascending: false }).limit(MAX_GROUPED);
    checkDb(open.error);
    const items = open.data ?? [];
    if (items.length < 2) return { ai: true, groups: [] };
    return withLlm(group, null,
      async (llm) => ({ ai: true, groups: await groupQuestions({ ...llm, deadlineAt }, items) }),
      () => ({ ai: false, groups: [] }));
  });
}
