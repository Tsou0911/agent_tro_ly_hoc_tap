import { HttpError, type Session } from "../../api";
import { vi } from "../../i18n/vi";
import { completeJson, type LlmConfig } from "../../llm/client";
import { agentStep, type AgentStep, type TutorIntent } from "../../llm/schemas";
import { plannerPrompt, withLocalePrompt } from "../prompts";
import { escalateToTeacher } from "./escalate";
import { answerGate, type AnswerGate } from "./answer-gate";
import type { HistoryTurn } from "./history";
import type { TutorResponse } from "./orchestrator";
import {
  getMyProgress, getTestReview, runSearch, suggestPractice,
  type Card, type ObservedChunk, type Observation, type ProgressObservation, type ReviewObservation,
} from "./tools";
import { checkGroundedAnswer, mentionsHiddenOption, type ReviewItem } from "./verify";

export type AgentBudget = { maxLlmCalls: number; maxSearches: number; deadlineMs: number };
export type AgentTrace = { action: "search" | "tool" | "answer" | "escalate" | "repair"; detail: string }[];

const DEFAULT_BUDGET: AgentBudget = { maxLlmCalls: 2, maxSearches: 2, deadlineMs: 25_000 };

/**
 * Tutor agent (C-23): code searches the original question, then a planner picks search / answer / escalate
 * under a hard budget. A rejected citation gets one repair; anything else that goes wrong escalates.
 */
export async function runTutorAgent(
  ctx: Session,
  llm: LlmConfig,
  input: { group_id: string; question: string; intent: TutorIntent; history?: HistoryTurn[] },
  budget?: Partial<AgentBudget>,
): Promise<TutorResponse & { trace: AgentTrace }> {
  const limits = { ...DEFAULT_BUDGET, ...budget };
  // The route's deadlineAt (counted from the request start) also bounds the loop.
  const deadline = Math.min(Date.now() + limits.deadlineMs, llm.deadlineAt ?? Infinity);
  const trace: AgentTrace = [];
  const observations: (Observation | ProgressObservation | ReviewObservation | { tool: "verifier"; reason: string })[] = [];
  const observed = new Map<string, ObservedChunk>();
  const data = { ids: new Set<string>(), review: [] as ReviewItem[] };
  const gates: AnswerGate[] = []; // one per reviewed attempt
  const cards: Card[] = [];
  let llmCalls = 0;
  let searches = 0;
  let repaired = false;

  const note = (action: AgentTrace[number]["action"], detail: string) => trace.push({ action, detail: detail.slice(0, 200) });
  const search = async (query: string) => {
    searches += 1;
    // The search line is shown to the student: never echo a query that names a hidden option of a wrong item.
    note("search", mentionsHiddenOption(query, data.review) ? "…" : query);
    const observation = await runSearch(ctx, input.group_id, query);
    // Show each chunk to the planner once; later searches list repeats by id only.
    observations.push({ ...observation, chunks: observation.chunks.filter((chunk) => !observed.has(chunk.id)) });
    for (const chunk of observation.chunks) observed.set(chunk.id, chunk);
  };
  const escalate = async (reason: string) => {
    note("escalate", reason);
    const esc = await escalateToTeacher(ctx, {
      group_id: input.group_id,
      question: input.question,
      ai_context: vi.tutorAgent.escalatedContext(
        input.intent.intent, reason, trace.map((step) => `- ${step.action}: ${step.detail}`).join("\n"),
      ),
    });
    return { type: "escalated" as const, answer: esc.message, citations: [], escalation_id: esc.escalationId, trace };
  };

  await search(input.question);
  for (;;) {
    if (Date.now() >= deadline) return escalate(vi.tutorAgent.reasonDeadline);
    if (llmCalls >= limits.maxLlmCalls) return escalate(vi.tutorAgent.reasonBudget);
    llmCalls += 1;

    let step: AgentStep;
    try {
      step = await completeJson(llm, "SMART", [
        { role: "system", content: withLocalePrompt(plannerPrompt) },
        {
          role: "user",
          content: JSON.stringify({
            question: input.question,
            intent: input.intent.intent,
            history: input.history ?? [],
            observations,
            remaining: { llm_calls: limits.maxLlmCalls - llmCalls, searches: limits.maxSearches - searches },
          }),
        },
      ], agentStep);
    } catch (error) {
      if (error instanceof HttpError && error.status === 502) return escalate(vi.tutorAgent.reasonPlannerInvalid);
      if (error instanceof HttpError && Date.now() >= deadline) return escalate(vi.tutorAgent.reasonDeadline);
      throw error;
    }

    if (step.action === "escalate") return escalate(vi.tutorAgent.reasonPlanner(step.reason));
    if (step.action === "search") {
      if (searches >= limits.maxSearches) return escalate(vi.tutorAgent.reasonBudget);
      await search(step.query);
      continue;
    }
    if (step.action === "get_my_progress") {
      note("tool", step.action);
      const progress = await getMyProgress(ctx, input.group_id);
      observations.push(progress);
      data.ids.add(progress.source_id);
      if (!cards.some((card) => card.kind === "progress")) cards.push({ kind: "progress", aims: progress.aims });
      continue;
    }
    if (step.action === "get_test_review") {
      note("tool", `${step.action} ${step.attempt_id}`);
      const review = await getTestReview(ctx, step.attempt_id);
      observations.push(review);
      if ("items" in review) {
        data.ids.add(review.source_id);
        data.review.push(...review.items);
        gates.push(answerGate(ctx.user.id, step.attempt_id));
      }
      continue;
    }
    if (step.action === "suggest_practice") {
      note("tool", `${step.action} ${step.mode}`);
      const card = suggestPractice(input.group_id, step.mode, step.topic);
      return {
        type: "answer", answer: vi.tutorAgent.practiceSuggested(vi.pages.practice.modes[step.mode], step.topic),
        citations: [], cards: [card], trace,
      };
    }

    note(repaired ? "repair" : "answer", `${step.parts.length} parts`);
    const grounded = await checkGroundedAnswer(ctx, input.group_id, step.parts, [...observed.values()], data);
    const said = step.parts.map((part) => part.text).join("\n");
    const leaks = grounded.ok && (await Promise.all(gates.map((gate) => gate([said])))).some(([revealed]) => revealed);
    const checked = leaks ? { ok: false as const, reason: "answer_leak" as const } : grounded;
    if (checked.ok) {
      return { type: "answer", answer: checked.answer, citations: checked.citations, trace, ...(cards.length ? { cards } : {}) };
    }
    if (checked.reason === "empty") return escalate(vi.tutorAgent.reasonEmpty);
    if (repaired) return escalate(vi.tutorAgent.reasonUnverified(checked.reason));
    repaired = true;
    observations.push({ tool: "verifier", reason: checked.reason });
  }
}
