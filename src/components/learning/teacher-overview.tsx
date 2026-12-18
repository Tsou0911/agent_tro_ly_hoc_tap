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
      <Link className="learn-question learn-card-link" href={`/teacher/groups/${g.id}`}>
        <div className="learn-row">
          <h3>{g.name}</h3>
          <span className="learn-badge">{g.language}</span>
        </div>
        <p className="learn-subtle">
          {g.memberCount}
          {t.studentCount}
          {g.join_code}
        </p>
        <div className="learn-actions">
          <span className="learn-badge">{t.memberBadge(g.memberCount)}</span>
          <span className="learn-badge">{t.aimBadge(g.activeAimCount)}</span>
          <span className={`learn-badge ${g.openQuestionCount > 0 ? "border-amber-200 bg-amber-50 text-amber-900" : ""}`}>
            {t.questionBadge(g.openQuestionCount)}
          </span>
        </div>
      </Link>

      <nav aria-label={t.quickAccess(g.name)} className="learn-actions">
        {GROUP_TAB_KEYS.map((tab) => (
          <Link
            key={tab}
            href={`/teacher/groups/${g.id}?tab=${tab}`}
            className="rounded-full border border-[#d4dfd6] bg-white px-2.5 py-1 max-[800px]:inline-flex max-[800px]:min-h-11 max-[800px]:items-center text-xs font-medium text-[#183e38] transition-colors hover:bg-[#f2f6f1]"
          >
            {vi.classTabs.tabs[tab]}
          </Link>
        ))}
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
          <span className="learn-badge border-amber-200 bg-amber-50 text-amber-900">{t.waiting(items.length)}</span>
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
