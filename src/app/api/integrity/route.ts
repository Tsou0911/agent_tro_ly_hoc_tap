import { z } from "zod";
import { checkDb, HttpError, jsonBody, requireGroup, respond, session, type Session } from "@/lib/api";
import { explainReport } from "@/lib/ai/integrity-explainer";
import { vi } from "@/lib/i18n/vi";
import type { Signal, SignalCode } from "@/lib/integrity/score";
import { withLlm } from "@/lib/llm/resolve";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

// One SMART call with a 30 s timeout and one JSON retry.
export const maxDuration = 60;

const uuid = z.string().uuid();
const explain = z.object({ session_id: uuid }).strict();
const change = z.union([
  z.object({ session_id: uuid, decision: z.enum(["cleared", "warned", "invalidated"]), note: z.string().trim().max(2000) }).strict(),
  z.object({ session_id: uuid, resume: z.literal(true) }).strict(),
]);

/** The stored report of a session in one of the teacher's own groups. */
async function ownReport(ctx: Session, sessionId: string) {
  const exam = await ctx.db.from("exam_sessions").select("test_id").eq("id", sessionId).maybeSingle();
  checkDb(exam.error);
  if (!exam.data) throw new HttpError(404, vi.api.notFound);
  const test = await ctx.db.from("tests").select("group_id").eq("id", exam.data.test_id).maybeSingle();
  checkDb(test.error);
  if (!test.data) throw new HttpError(404, vi.api.notFound);
  const group = await requireGroup(ctx, test.data.group_id);
  const report = await ctx.db.from("integrity_reports").select("*").eq("session_id", sessionId).maybeSingle();
  checkDb(report.error);
  if (!report.data) throw new HttpError(404, vi.integrity.noReport);
  return { group, report: report.data };
}

/** M8-05: explains the computed signals in plain words (rule 13); written once, then read from the report. */
export function POST(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const input = explain.parse(await jsonBody(req));
    const { group, report } = await ownReport(ctx, input.session_id);
    if (report.explanation) return { explanation: report.explanation };
    enforceRateLimit(`integrity-explain:${ctx.user.id}`, { limit: 6, windowMs: 60_000 });
    const explanation = await withLlm(group, null,
      (llm) => explainReport(llm, {
        score: report.score, level: report.level,
        signals: report.signals as unknown as Signal[], insufficient: report.insufficient as SignalCode[],
      }),
      () => { throw new HttpError(422, vi.integrity.noAi, "NO_AI"); });
    if (!explanation) throw new HttpError(502, vi.integrity.explainFailed);
    // computed_at: a report recomputed meanwhile must not keep an explanation of the old signals.
    const saved = await createAdminClient().from("integrity_reports").update({ explanation })
      .eq("session_id", input.session_id).eq("computed_at", report.computed_at);
    checkDb(saved.error);
    return { explanation };
  });
}

/** M8-10: the teacher's decision (a record, it changes no score), or reopening an exam the violation policy locked. */
export function PATCH(req: Request) {
  return respond(async () => {
    const ctx = await session("teacher");
    const input = change.parse(await jsonBody(req));
    enforceRateLimit(`integrity:${ctx.user.id}`, { limit: 30 });
    if ("resume" in input) {
      // resume_exam checks that the caller is the group's teacher and that the session is locked.
      const resumed = await ctx.db.rpc("resume_exam", { p_session_id: input.session_id });
      checkDb(resumed.error);
      return { status: resumed.data };
    }
    await ownReport(ctx, input.session_id);
    const saved = await createAdminClient().from("integrity_reports").update({
      teacher_decision: input.decision, teacher_note: input.note || null,
      decided_at: new Date().toISOString(), decided_by: ctx.user.id,
    }).eq("session_id", input.session_id);
    checkDb(saved.error);
    return { decision: input.decision };
  });
}
