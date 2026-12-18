import Link from "next/link";
import { vi } from "@/lib/i18n/vi";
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
        {g.language} · {t.memberBadge(g.memberCount)} · {t.aimBadge(g.activeAimCount)} · {vi.groups.classCode} {g.join_code}
      </p>

      <nav aria-label={t.quickAccess(g.name)} className="learn-links">
        {GROUP_TAB_KEYS.map((tab) => <Link key={tab} href={`/teacher/groups/${g.id}?tab=${tab}`}>{vi.classTabs.tabs[tab]}</Link>)}
      </nav>

      <InviteActions code={g.join_code} name={g.name} />
    </article>
  );
}

export interface OpenQuestion { id: string; group_id: string; question: string; created_at: string; studentName: string; groupName: string }

export function OpenQuestions({ items }: { items: OpenQuestion[] }) {
  return (
    <section className="learn-box">
      <div className="learn-row">
        <h2>{t.questionsTitle}</h2>
        {items.length > 0 && (
          <span className="learn-badge" data-tone="warn">{t.waiting(items.length)}</span>
        )}
      </div>
      {items.length ? (
        items.map((item) => (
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
        ))
      ) : (
        <Empty title={t.noQuestionsTitle}>{t.noQuestions}</Empty>
      )}
    </section>
  );
}

export interface LateItem { student: string; groupName?: string; test: { id: string; group_id: string; title: string; due_date: string | null } }

export function LateList({ items }: { items: LateItem[] }) {
  return (
    <section className="learn-box">
      <h2>{t.lateTitle}</h2>
      {items.length ? (
        items.map(({ student, groupName, test }, i) => (
          <div className="learn-item" key={test.id + i}>
            <strong>
              {student} · {test.title}
            </strong>
            <Link href={`/teacher/tests?group=${test.group_id}`} className="learn-link">
              {groupName}
            </Link>
            {test.due_date && (
              <span className="learn-subtle">
                {t.lateDue} {dateLabel(test.due_date, true)}
              </span>
            )}
          </div>
        ))
      ) : (
        <Empty title={t.noLate} />
      )}
    </section>
  );
}
