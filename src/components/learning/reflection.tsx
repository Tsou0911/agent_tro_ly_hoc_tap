"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { vi } from "@/lib/i18n/vi";
import { Notice, Submit, request, useAction } from "./client";
import { ReflectionChat } from "./reflection-chat";

const R = vi.reflection;

interface Reflection {
  plan_goals: unknown;
  strengths: string | null;
  weaknesses: string | null;
  next_week_action: string | null;
}

type Stage = "plan" | "reflect" | "chat";
const STAGES: Stage[] = ["plan", "reflect", "chat"];

function extractGoals(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string").map((s) => s.trim()).filter(Boolean);
}

function parseGoalsInput(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function ReflectionForm({
  groupId,
  week,
  row,
}: {
  groupId: string;
  week: string;
  row: Reflection | null;
}) {
  const op = useAction();
  const baseId = useId();
  const savedGoalsList = extractGoals(row?.plan_goals);
  const [stage, setStage] = useState<Stage>("plan");
  const [goals, setGoals] = useState(() => savedGoalsList.join("\n"));
  const [strengths, setStrengths] = useState(() => row?.strengths ?? "");
  const [weaknesses, setWeaknesses] = useState(() => row?.weaknesses ?? "");
  const [nextWeekAction, setNextWeekAction] = useState(() => row?.next_week_action ?? "");

  const parsedGoals = parseGoalsInput(goals);
  const goalCount = parsedGoals.length;
  const isDirty =
    parsedGoals.join("\n") !== savedGoalsList.join("\n") ||
    strengths.trim() !== (row?.strengths ?? "").trim() ||
    weaknesses.trim() !== (row?.weaknesses ?? "").trim() ||
    nextWeekAction.trim() !== (row?.next_week_action ?? "").trim();

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const at = STAGES.indexOf(stage);
    const nextStage = ({
      ArrowLeft: STAGES[(at + STAGES.length - 1) % STAGES.length],
      ArrowRight: STAGES[(at + 1) % STAGES.length],
      Home: STAGES[0],
      End: STAGES[STAGES.length - 1],
    } as Record<string, Stage | undefined>)[event.key];
    if (!nextStage) return;
    event.preventDefault();
    setStage(nextStage);
    document.getElementById(`${baseId}-tab-${nextStage}`)?.focus();
  }

  return (
    <section className="learn-box" aria-labelledby={`${baseId}-heading`}>
      <div className="learn-row">
        <h2 id={`${baseId}-heading`}>{R.heading}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <span className="learn-badge">{R.week(week.split("-").reverse().join("/"))}</span>
          <span className="learn-badge">{R.goals(goalCount)}</span>
        </div>
      </div>

      {(row || isDirty) && (
        <p className="learn-subtle" aria-live="polite">
          {row ? R.saved : R.notSaved}
          {isDirty ? R.dirty : ""}
        </p>
      )}

      <div className="class-tabs" role="tablist" aria-label={R.stages}>
        {(
          [
            { id: "plan" as const, label: R.plan },
            { id: "reflect" as const, label: R.reflect },
            { id: "chat" as const, label: R.chatTab },
          ] as const
        ).map((tab) => {
          const selected = stage === tab.id;
          return (
            <button
              key={tab.id}
              id={`${baseId}-tab-${tab.id}`}
              role="tab"
              type="button"
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={
                "rounded-full border px-4 py-2 text-sm font-medium transition-colors " +
                (selected
                  ? "border-emerald-900 bg-emerald-900 text-white"
                  : "border-[#d4dfd6] bg-white text-[#183e38] hover:bg-[#f2f6f1]")
              }
              onClick={() => setStage(tab.id)}
              onKeyDown={handleTabKeyDown}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <form
        className="learn-form"
        hidden={stage === "chat"}
        onSubmit={(e) => {
          e.preventDefault();
          void op.run(async () => {
            await request(
              "aims",
              {
                group_id: groupId,
                week_start: week,
                plan_goals: parsedGoals,
                strengths: strengths.trim(),
                weaknesses: weaknesses.trim(),
                next_week_action: nextWeekAction.trim(),
              },
              "PUT",
            );
          }, R.savedNotice);
        }}
      >
        <div
          id={`${baseId}-panel-plan`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-plan`}
          hidden={stage !== "plan"}
        >
          <label>
            {R.goalsLabel}
            <textarea
              name="goals"
              rows={4}
              maxLength={2000}
              value={goals}
              onChange={(e) => setGoals(e.target.value)}
              placeholder={R.goalsPlaceholder}
            />
          </label>
        </div>

        <div
          id={`${baseId}-panel-reflect`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-reflect`}
          hidden={stage !== "reflect"}
        >
          <div className="learn-list">
            <label>
              {R.strengths}
              <textarea
                name="strengths"
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                maxLength={2000}
              />
            </label>
            <label>
              {R.weaknesses}
              <textarea
                name="weaknesses"
                value={weaknesses}
                onChange={(e) => setWeaknesses(e.target.value)}
                maxLength={2000}
              />
            </label>
            <label>
              {R.next}
              <textarea
                name="next_week_action"
                value={nextWeekAction}
                onChange={(e) => setNextWeekAction(e.target.value)}
                maxLength={2000}
              />
            </label>
          </div>
        </div>

        <Submit pending={op.pending}>{R.save}</Submit>
        <Notice notice={op.notice} />
      </form>

      <div
        id={`${baseId}-panel-chat`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-chat`}
        hidden={stage !== "chat"}
      >
        <ReflectionChat
          groupId={groupId}
          onDone={(fields) => {
            if (fields.strengths) setStrengths(fields.strengths);
            if (fields.weaknesses) setWeaknesses(fields.weaknesses);
            if (fields.next_week_action) setNextWeekAction(fields.next_week_action);
          }}
        />
      </div>
    </section>
  );
}
