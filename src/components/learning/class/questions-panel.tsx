"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { QuestionGroup } from "@/lib/ai/teacher/escalation-assist";
import { vi } from "@/lib/i18n/vi";
import { Notice, request, useAction } from "../client";
import { dateLabel, Empty } from "../common";
import { ReplyForm } from "../tutor";
import type { GroupEscalationItem } from "./types";

const t = vi.classTabs;
const a = vi.teacherAssist;
type GroupResult = { ai: boolean; groups: QuestionGroup[] };

/** Groups open questions by topic on demand (C-27); read-only, nothing is saved. */
function QuestionGroups({ groupId, escalations }: { groupId: string; escalations: GroupEscalationItem[] }) {
  const op = useAction();
  const [result, setResult] = useState<GroupResult | null>(null);
  const questionOf = new Map(escalations.map((item) => [item.id, item.question]));
  return (
    <div className="learn-form">
      <div>
        <Button type="button" variant="outline" disabled={op.pending} onClick={() => void op.run(async () => {
          setResult(await request<GroupResult>("escalations/assist", { action: "group", group_id: groupId }));
        }, "", false)}>
          {op.pending ? vi.common.processing : a.group}
        </Button>
      </div>
      <Notice notice={op.notice} />
      {result && (result.groups.length ? (
        <ul className="learn-list">
          {result.groups.map((group) => (
            <li key={group.escalation_ids[0]}>
              <div className="learn-row">
                <strong>{group.label}</strong>
                <span className="learn-badge">{a.groupCount(group.escalation_ids.length)}</span>
              </div>
              <ul className="list-disc pl-5">
                {group.escalation_ids.filter((id) => questionOf.has(id)).map((id) => (
                  <li key={id} className="learn-subtle learn-wrap">{questionOf.get(id)}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <p className="learn-subtle" role="status">{result.ai ? a.groupsEmpty : a.groupsNoAi}</p>
      ))}
    </div>
  );
}

export function QuestionsPanel({ groupId, escalations, openCount }: { groupId: string; escalations: GroupEscalationItem[]; openCount: number }) {
  return (
    <section className="learn-box">
      <div className="learn-row">
        <h2>{t.questionsHeading(escalations.length)}</h2>
        <span className="learn-badge">{t.waiting(openCount)}</span>
      </div>

      {openCount >= 2 && <QuestionGroups groupId={groupId} escalations={escalations} />}

      {!escalations.length ? (
        <Empty title={t.questionsEmptyTitle}>{t.questionsEmpty}</Empty>
      ) : (
        escalations.map((item) => (
          <article className="learn-question" key={item.id}>
            <div className="learn-row">
              <div>
                <strong>{item.studentName}</strong>
                <p className="learn-subtle">{dateLabel(item.created_at, true)}</p>
              </div>
              <span
                className={`learn-badge border ${
                  item.status === "open"
                    ? "border-amber-200 bg-amber-50 text-amber-900"
                    : "border-emerald-200 bg-emerald-50 text-emerald-800"
                }`}
              >
                {item.status === "open" ? t.open : t.answered}
              </span>
            </div>

            <h3>{item.question}</h3>

            {item.ai_context && (
              <div className="learn-quote">
                <p className="learn-subtle font-semibold">{t.aiContext}</p>
                <p className="learn-wrap">{item.ai_context}</p>
              </div>
            )}

            {item.status === "open" ? (
              <ReplyForm id={item.id} />
            ) : (
              <div className="learn-feedback">
                <strong>
                  {t.teacherReply}
                  {item.answered_at ? ` · ${dateLabel(item.answered_at, true)}` : ""}
                </strong>
                <p className="learn-wrap">{item.teacher_reply}</p>
              </div>
            )}
          </article>
        ))
      )}
    </section>
  );
}
