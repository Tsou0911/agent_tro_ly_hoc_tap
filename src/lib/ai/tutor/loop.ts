import { HttpError, type Session } from "../../api";
import { vi } from "../../i18n/vi";
import { completeJson, type LlmConfig } from "../../llm/client";
import { agentStep, type AgentStep, type TutorIntent } from "../../llm/schemas";
import { plannerPrompt } from "../prompts";
import { escalateToTeacher } from "./escalate";
import type { HistoryTurn } from "./history";
import type { TutorResponse } from "./orchestrator";
import { runSearch, type ObservedChunk, type Observation } from "./tools";
import { checkGroundedAnswer } from "./verify";

export type AgentBudget = { maxLlmCalls: number; maxSearches: number; deadlineMs: number };
export type AgentTrace = { action: "search" | "answer" | "escalate" | "repair"; detail: string }[];

const DEFAULT_BUDGET: AgentBudget = { maxLlmCalls: 3, maxSearches: 3, deadlineMs: 40_000 };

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
  const started = Date.now();
  const trace: AgentTrace = [];
  const observations: (Observation | { tool: "verifier"; reason: string })[] = [];
  const observed = new Map<string, ObservedChunk>();
  let llmCalls = 0;
  let searches = 0;
  let repaired = false;

  const note = (action: AgentTrace[number]["action"], detail: string) => trace.push({ action, detail: detail.slice(0, 200) });
  const search = async (query: string) => {
    searches += 1;
    note("search", query);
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
    if (Date.now() - started >= limits.deadlineMs) return escalate(vi.tutorAgent.reasonDeadline);
    if (llmCalls >= limits.maxLlmCalls) return escalate(vi.tutorAgent.reasonBudget);
    llmCalls += 1;

    let step: AgentStep;
    try {
      step = await completeJson(llm, "SMART", [
        { role: "system", content: plannerPrompt },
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
      throw error;
    }

    if (step.action === "escalate") return escalate(vi.tutorAgent.reasonPlanner(step.reason));
    if (step.action === "search") {
      if (searches >= limits.maxSearches) return escalate(vi.tutorAgent.reasonBudget);
      await search(step.query);
      continue;
    }

    note(repaired ? "repair" : "answer", `${step.parts.length} parts`);
    const checked = await checkGroundedAnswer(ctx, input.group_id, step.parts, [...observed.values()]);
    if (checked.ok) return { type: "answer", answer: checked.answer, citations: checked.citations, trace };
    if (checked.reason === "empty") return escalate(vi.tutorAgent.reasonEmpty);
    if (repaired) return escalate(vi.tutorAgent.reasonUnverified(checked.reason));
    repaired = true;
    observations.push({ tool: "verifier", reason: checked.reason });
  }
}
