"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { Notice, Submit, request, useAction } from "./client";

interface Reflection {
  plan_goals: unknown;
  strengths: string | null;
  weaknesses: string | null;
  next_week_action: string | null;
}

type Stage = "plan" | "reflect";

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
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") {
      return;
    }
    event.preventDefault();
    const nextStage: Stage =
      event.key === "Home"
        ? "plan"
        : event.key === "End"
          ? "reflect"
          : stage === "plan"
            ? "reflect"
            : "plan";
    setStage(nextStage);
    document.getElementById(`${baseId}-tab-${nextStage}`)?.focus();
  }

  return (
    <section className="learn-box" aria-labelledby={`${baseId}-heading`}>
      <div className="learn-row">
        <h2 id={`${baseId}-heading`}>Nhật ký tuần</h2>
        <div className="flex flex-wrap items-center gap-2">
          <span className="learn-badge">Tuần từ {week.split("-").reverse().join("/")}</span>
          <span className="learn-badge">{goalCount} mục tiêu</span>
        </div>
      </div>

      {(row || isDirty) && (
        <p className="learn-subtle" aria-live="polite">
          {row ? "Đã lưu bản tuần này" : "Chưa có bản lưu tuần này"}
          {isDirty ? " · Có thay đổi chưa lưu" : ""}
        </p>
      )}

      <div className="class-tabs" role="tablist" aria-label="Giai đoạn nhật ký tuần">
        {(
          [
            { id: "plan" as const, label: "Plan · Lập kế hoạch" },
            { id: "reflect" as const, label: "Reflect · Nhìn lại" },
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
          }, "Đã lưu nhật ký tuần.");
        }}
      >
        <div
          id={`${baseId}-panel-plan`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-plan`}
          hidden={stage !== "plan"}
        >
          <label>
            Mục tiêu cá nhân, mỗi dòng một mục
            <textarea
              name="goals"
              rows={4}
              maxLength={2000}
              value={goals}
              onChange={(e) => setGoals(e.target.value)}
              placeholder="Ví dụ: Kể lại một đoạn hội thoại bằng lời của mình."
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
              Điều đã làm tốt
              <textarea
                name="strengths"
                value={strengths}
                onChange={(e) => setStrengths(e.target.value)}
                maxLength={2000}
              />
            </label>
            <label>
              Điều còn khó
              <textarea
                name="weaknesses"
                value={weaknesses}
                onChange={(e) => setWeaknesses(e.target.value)}
                maxLength={2000}
              />
            </label>
            <label>
              Hành động cho tuần tới
              <textarea
                name="next_week_action"
                value={nextWeekAction}
                onChange={(e) => setNextWeekAction(e.target.value)}
                maxLength={2000}
              />
            </label>
          </div>
        </div>

        <Submit pending={op.pending}>Lưu nhật ký</Submit>
        <Notice notice={op.notice} />
      </form>
    </section>
  );
}
