import { checkDb, type Session } from "../../api";
import { vi } from "../../i18n/vi";
import { refuseDoMyWork, requestsFinishedWork } from "../guardrails";
import { retrieve } from "../../rag/retriever";
import { citationPlace, toCitation } from "../../rag/citation";
import { escalateToTeacher } from "./escalate";
import type { Question, TutorResponse } from "./orchestrator";

const MAX_EXCERPTS = 2;
const EXCERPT_CHARS = 600;

/**
 * Tutor without an LLM (ROADMAP §2.1 tier 3): the closest material passages verbatim with citations,
 * and the question goes to the teacher. Guardrails and retrieval are deterministic code.
 */
export async function noAiTutor(ctx: Session, input: Question): Promise<TutorResponse> {
  const question = [input.question, input.ocr_text ?? ""].filter(Boolean).join("\n").slice(0, 5000);
  if (requestsFinishedWork(question)) return { type: "refused", answer: refuseDoMyWork(question), citations: [] };

  const chunks = (await retrieve(ctx, input.group_id, question)).slice(0, MAX_EXCERPTS);
  const titles = new Map<string, string>();
  if (chunks.length) {
    const materials = await ctx.db.from("materials").select("id,title").eq("group_id", input.group_id)
      .in("id", [...new Set(chunks.map((c) => c.material_id))]);
    checkDb(materials.error);
    for (const m of materials.data ?? []) titles.set(m.id, m.title);
  }
  const cited = chunks.filter((c) => titles.has(c.material_id));
  const citations = cited.map((c) => toCitation(titles.get(c.material_id)!, c));
  const excerpts = cited.map((c, i) => {
    const text = c.content.length > EXCERPT_CHARS ? `${c.content.slice(0, EXCERPT_CHARS).trimEnd()}…` : c.content;
    return `${text} ${vi.ai.sourceLabel(citations[i]!.title, c.chunk_index, citationPlace(citations[i]!))}`;
  });

  // One open escalation per 30 minutes is enough for the teacher; repeated messages reuse it instead of piling up.
  const recent = await ctx.db.from("escalations").select("id").eq("group_id", input.group_id).eq("student_id", ctx.user.id)
    .eq("status", "open").gte("created_at", new Date(Date.now() - 30 * 60_000).toISOString()).limit(1).maybeSingle();
  checkDb(recent.error);
  const escalationId = recent.data?.id
    ?? (await escalateToTeacher(ctx, { group_id: input.group_id, question, ai_context: vi.ai.noAiContext(cited.length) })).escalationId;
  const answer = [cited.length ? vi.ai.noAiIntro : vi.ai.noAiNoMatch, ...excerpts, vi.ai.noAiEscalated].join("\n\n");
  return { type: "no_ai", answer, citations, escalation_id: escalationId };
}
