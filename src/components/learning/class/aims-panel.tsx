import { daysLeft } from "@/lib/progress/aims";
import { vi } from "@/lib/i18n/vi";
import { dateLabel, Empty } from "../common";
import { AimForm } from "../groups";
import type { GroupAimItem } from "./types";

const t = vi.classTabs;

export function AimsPanel({ groupId, aims, nowIso }: { groupId: string; aims: GroupAimItem[]; nowIso: string }) {
  return (
    <div className="learn-two">
      <section className="learn-box">
        <h2>{t.aimsHeading(aims.length)}</h2>
        {!aims.length ? (
          <Empty title={t.aimsEmptyTitle}>{t.aimsEmpty}</Empty>
        ) : (
          aims.map((aim) => (
            <article className="learn-item" key={aim.id}>
              <div className="learn-row">
                <h3>{aim.title}</h3>
                <span className="learn-actions">
                  {aim.cadence !== "once" && <span className="learn-badge">{vi.aimCadence[aim.cadence]}</span>}
                  <span className="learn-badge">{t.daysLeft(daysLeft(aim, nowIso))}</span>
                </span>
              </div>
              <p className="learn-subtle">
                {dateLabel(aim.start_date)} – {dateLabel(aim.end_date)}
              </p>
              {aim.description && <p className="learn-wrap">{aim.description}</p>}
              <dl className="learn-stats">
                <div>
                  <dt>{t.targetTests}</dt>
                  <dd>{t.targetTestsValue(aim.target_tests, aim.target_min_score)}</dd>
                </div>
                <div>
                  <dt>{t.targetListening}</dt>
                  <dd>{t.countUnit(aim.target_listening)}</dd>
                </div>
                <div>
                  <dt>{t.targetWriting}</dt>
                  <dd>{t.countUnit(aim.target_writing)}</dd>
                </div>
                <div>
                  <dt>{t.targetSpeaking}</dt>
                  <dd>{t.minutesUnit(aim.target_speaking_mins)}</dd>
                </div>
              </dl>
            </article>
          ))
        )}
      </section>
      <section className="learn-box">
        <h2>{vi.teacherGroups.addGoal}</h2>
        <AimForm groupId={groupId} />
      </section>
    </div>
  );
}
