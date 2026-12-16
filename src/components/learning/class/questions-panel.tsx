import { vi } from "@/lib/i18n/vi";
import { dateLabel, Empty } from "../common";
import { ReplyForm } from "../tutor";
import type { GroupEscalationItem } from "./types";

const t = vi.classTabs;

export function QuestionsPanel({ escalations, openCount }: { escalations: GroupEscalationItem[]; openCount: number }) {
  return (
    <section className="learn-box">
      <div className="learn-row">
        <h2>{t.questionsHeading(escalations.length)}</h2>
        <span className="learn-badge">{t.waiting(openCount)}</span>
      </div>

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
