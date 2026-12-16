import { checkDb, type Session } from "../../api";
import { vi } from "../../i18n/vi";
import { refuseDoMyWork, requestsFinishedWork } from "../guardrails";
import { retrieve } from "../../rag/retriever";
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
  const citations = cited.map((c) => ({ title: titles.get(c.material_id)!, chunkIndex: c.chunk_index }));
  const excerpts = cited.map((c) => {
    const text = c.content.length > EXCERPT_CHARS ? `${c.content.slice(0, EXCERPT_CHARS).trimEnd()}…` : c.content;
    return `${text} ${vi.ai.sourceLabel(titles.get(c.material_id)!, c.chunk_index)}`;
  });

  const esc = await escalateToTeacher(ctx, { group_id: input.group_id, question, ai_context: vi.ai.noAiContext(cited.length) });
  const answer = [cited.length ? vi.ai.noAiIntro : vi.ai.noAiNoMatch, ...excerpts, vi.ai.noAiEscalated].join("\n\n");
  return { type: "no_ai", answer, citations, escalation_id: esc.escalationId };
}
