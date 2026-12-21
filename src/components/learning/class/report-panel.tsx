"use client";

import { useState } from "react";
import { vi } from "@/lib/i18n/vi";
import type { WeeklyFacts } from "@/lib/progress/weekly-report";
import { Notice, Submit, request, useAction, val } from "../client";
import { dateLabel } from "../common";

const t = vi.weeklyReport;

export interface WeeklyReportResponse {
  facts: WeeklyFacts;
  inactive: { id: string; name: string }[];
  commentary: string[] | null;
  no_ai: boolean;
  ai_error: string | null;
}

export function ReportPanel({ groupId }: { groupId: string }) {
  const op = useAction();
  const [report, setReport] = useState<WeeklyReportResponse | null>(null);
  const f = report?.facts;

  return (
    <section className="learn-box">
      <h2>{t.heading}</h2>
      <p className="learn-subtle">{t.intro}</p>
      <form
        className="learn-form"
        onSubmit={(e) => {
          e.preventDefault();
          const week = val(new FormData(e.currentTarget), "week");
          const params = new URLSearchParams({ group_id: groupId, ...(week && { week }) });
          void op.run(async () => setReport(await request<WeeklyReportResponse>(`reports?${params}`, undefined, "GET")), "", false);
        }}
      >
        <label>
          {t.week}
          <input name="week" type="date" />
        </label>
        <Submit pending={op.pending}>{t.create}</Submit>
        <Notice notice={op.notice} />
      </form>

      <div aria-live="polite">
        {f && report && (
          <article className="learn-question">
            <h3>{t.range(dateLabel(f.week_start), dateLabel(f.week_end))}</h3>
            <dl className="learn-stats">
              <div><dt>{t.active}</dt><dd>{t.ofStudents(f.active_students, f.students)}</dd></div>
              <div><dt>{t.aims(f.aims)}</dt><dd>{t.aimStatus(f.aim_status.done, f.aim_status.on_track, f.aim_status.at_risk, f.aim_status.late)}</dd></div>
              <div><dt>{t.tests}</dt><dd>{f.avg_test_score === null ? t.noScore : t.score(f.avg_test_score, f.tests_graded)}</dd></div>
              <div><dt>{t.practice}</dt><dd>{t.practiceValue(f.practice.listening, f.practice.speaking, f.practice.writing, f.practice.image, f.practice.reading)}</dd></div>
              <div><dt>{t.questions}</dt><dd>{t.questionsValue(f.escalations_opened, f.escalations_answered)}</dd></div>
              <div><dt>{t.weakest}</dt><dd>{f.weakest_skill ? vi.mastery.skills[f.weakest_skill] : t.noData}</dd></div>
            </dl>
            <p>
              <strong>{t.inactive(report.inactive.length)}</strong>
              {report.inactive.length > 0 && ` ${report.inactive.map((s) => s.name).join(", ")}`}
            </p>
            <div className="learn-feedback">
              <strong>{t.commentary}</strong>
              {report.commentary?.length ? (
                report.commentary.map((sentence, i) => <p key={i} className="learn-wrap">{sentence}</p>)
              ) : (
                <p className="learn-subtle">{report.ai_error ?? (report.no_ai ? t.noAi : t.noCommentary)}</p>
              )}
            </div>
          </article>
        )}
      </div>
    </section>
  );
}
