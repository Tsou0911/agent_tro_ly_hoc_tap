"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import { classLanguage } from "@/lib/languages";
import { dateLabel, Empty } from "./common";
import { InviteActions } from "./groups";
import { GROUP_TAB_KEYS } from "./class/types";

const t = vi.teacherGroups;

export interface ClassCardData {
  id: string;
  name: string;
  language: string;
  join_code: string;
  memberCount: number;
  activeAimCount: number;
  openQuestionCount: number;
}

export function ClassCard({ group: g }: { group: ClassCardData }) {
  return (
    <article className="learn-item">
      <div className="learn-row">
        <h3><Link className="learn-link" href={`/teacher/groups/${g.id}`}>{g.name}</Link></h3>
        {g.openQuestionCount > 0 && <span className="learn-badge" data-tone="warn">{t.questionBadge(g.openQuestionCount)}</span>}
      </div>
      <p className="learn-subtle">
        {classLanguage(g.language)} · {t.memberBadge(g.memberCount)} · {t.aimBadge(g.activeAimCount)} · {vi.groups.classCode} {g.join_code}
      </p>

      <nav aria-label={t.quickAccess(g.name)} className="learn-links">
        {GROUP_TAB_KEYS.map((tab) => <Link key={tab} href={`/teacher/groups/${g.id}?tab=${tab}`}>{vi.classTabs.tabs[tab]}</Link>)}
      </nav>

      <InviteActions code={g.join_code} name={g.name} />
    </article>
  );
}

export interface OpenQuestion { id: string; group_id: string; question: string; created_at: string; studentName: string; groupName: string }
export interface LateItem { student: string; groupName?: string; test: { id: string; group_id: string; title: string; due_date: string | null } }

function groupByClass<T>(items: T[], getId: (item: T) => string, getName: (item: T) => string) {
  const map = new Map<string, { groupId: string; groupName: string; items: T[] }>();
  for (const item of items) {
    const groupId = getId(item);
    const existing = map.get(groupId);
    if (existing) existing.items.push(item);
    else map.set(groupId, { groupId, groupName: getName(item), items: [item] });
  }
  return Array.from(map.values()).sort((a, b) => b.items.length - a.items.length);
}

/**
 * Progressive drill-down KPI bar for the teacher dashboard:
 * - Classes: static class count
 * - Open questions: click -> per-class counts -> click a class -> questions of that class
 * - Late submissions: click -> per-class counts -> click a class -> late submissions of that class
 */
export function TeacherStats({
  classCount,
  questions,
  late,
}: {
  classCount: number;
  questions: OpenQuestion[];
  late: LateItem[];
}) {
  const [panel, setPanel] = useState<"questions" | "late" | null>(null);
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);

  function togglePanel(next: "questions" | "late") {
    setPanel((curr) => (curr === next ? null : next));
    setExpandedGroupId(null);
  }

  const questionGroups = groupByClass(questions, (q) => q.group_id, (q) => q.groupName);
  const lateGroups = groupByClass(late, (l) => l.test.group_id, (l) => l.groupName || t.classes);

  return (
    <div className="learn-list">
      <div className="learn-box learn-stats">
        <div className="learn-stat-btn" style={{ cursor: "default" }}>
          <span className="learn-stat-label">{t.classes}</span>
          <span className="learn-stat-value">{classCount}</span>
        </div>

        <button
          type="button"
          className="learn-stat-btn"
          aria-expanded={panel === "questions"}
          onClick={() => togglePanel("questions")}
        >
          <span className="learn-stat-label">
            {t.openQuestions}
            {panel === "questions" ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </span>
          <span className="learn-stat-value">{questions.length}</span>
        </button>

        <button
          type="button"
          className="learn-stat-btn"
          aria-expanded={panel === "late"}
          onClick={() => togglePanel("late")}
        >
          <span className="learn-stat-label">
            {t.overdue}
            {panel === "late" ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </span>
          <span className="learn-stat-value">{late.length}</span>
        </button>
      </div>

      {panel === "questions" && (
        <section className="learn-box" aria-label={t.questionsTitle}>
          <div className="learn-row">
            <h2>{t.questionsTitle}</h2>
            <Button type="button" size="sm" variant="outline" onClick={() => setPanel(null)}>
              {t.closePanel}
            </Button>
          </div>
          {questionGroups.length === 0 ? (
            <Empty title={t.noQuestionsTitle}>{t.noQuestions}</Empty>
          ) : (
            questionGroups.map((group) => {
              const open = expandedGroupId === group.groupId;
              return (
                <div className="learn-item" key={group.groupId}>
                  <button
                    type="button"
                    className="learn-row"
                    style={{ width: "100%", background: "transparent", border: 0, padding: "0.25rem 0", cursor: "pointer", font: "inherit", textAlign: "left" }}
                    aria-expanded={open}
                    onClick={() => setExpandedGroupId(open ? null : group.groupId)}
                  >
                    <strong className="inline-flex items-center gap-1">
                      {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      {group.groupName}
                    </strong>
                    <span className="learn-badge" data-tone="warn">{t.questionBadge(group.items.length)}</span>
                  </button>
                  {open && (
                    <div className="learn-list">
                      {group.items.map((item) => (
                        <article className="learn-item" key={item.id}>
                          <div className="learn-row">
                            <strong>{item.studentName}</strong>
                            <span className="learn-subtle">{dateLabel(item.created_at, true)}</span>
                          </div>
                          <p className="learn-wrap">{item.question}</p>
                          <Link href={`/teacher/groups/${item.group_id}?tab=questions`} className="learn-link">
                            {t.replyIn(item.groupName)}
                          </Link>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}

      {panel === "late" && (
        <section className="learn-box" aria-label={t.lateTitle}>
          <div className="learn-row">
            <h2>{t.lateTitle}</h2>
            <Button type="button" size="sm" variant="outline" onClick={() => setPanel(null)}>
              {t.closePanel}
            </Button>
          </div>
          {lateGroups.length === 0 ? (
            <Empty title={t.noLate} />
          ) : (
            lateGroups.map((group) => {
              const open = expandedGroupId === group.groupId;
              return (
                <div className="learn-item" key={group.groupId}>
                  <button
                    type="button"
                    className="learn-row"
                    style={{ width: "100%", background: "transparent", border: 0, padding: "0.25rem 0", cursor: "pointer", font: "inherit", textAlign: "left" }}
                    aria-expanded={open}
                    onClick={() => setExpandedGroupId(open ? null : group.groupId)}
                  >
                    <strong className="inline-flex items-center gap-1">
                      {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      {group.groupName}
                    </strong>
                    <span className="learn-badge" data-tone="warn">{t.lateBadge(group.items.length)}</span>
                  </button>
                  {open && (
                    <div className="learn-list">
                      {group.items.map(({ student, test }, i) => (
                        <div className="learn-item" key={`${test.id}-${i}`}>
                          <strong>{student} · {test.title}</strong>
                          {test.due_date && (
                            <span className="learn-subtle">{t.lateDue} {dateLabel(test.due_date, true)}</span>
                          )}
                          <Link href={`/teacher/tests?group=${test.group_id}`} className="learn-link">
                            {t.openTestsIn(group.groupName)}
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}
    </div>
  );
}
