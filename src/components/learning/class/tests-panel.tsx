import Link from "next/link";
import { vi } from "@/lib/i18n/vi";
import { dateLabel, Empty } from "../common";
import { Publish } from "../tests/teacher-actions";
import type { Ref } from "react";
import { TestBuilder, type AddProposals } from "../tests/test-builder";
import type { GroupTestItem } from "./types";

const t = vi.classTabs;

export function TestsPanel({ groupId, tests, addRef }: { groupId: string; tests: GroupTestItem[]; addRef: Ref<AddProposals> }) {
  const gradingHref = `/teacher/tests?group=${groupId}`;
  return (
    <div className="learn-list">
      <details className="learn-box learn-details">
        <summary>{t.newTest}</summary>
        <TestBuilder groupId={groupId} addRef={addRef} />
      </details>

      <section className="learn-box">
        <div className="learn-row">
          <h2>
            {vi.teacherGroups.tests} ({tests.length})
          </h2>
          <Link className="learn-link" href={gradingHref}>
            {t.gradingPage}
          </Link>
        </div>

        {!tests.length ? (
          <Empty title={t.testsEmptyTitle}>{t.testsEmpty}</Empty>
        ) : (
          tests.map((test) => (
            <article className="learn-item" key={test.id}>
              <div className="learn-row">
                <h3>{test.title}</h3>
                <span
                  className="learn-badge"
                  data-tone={test.is_published ? "ok" : "warn"}
                >
                  {test.is_published ? t.published : t.draft}
                </span>
              </div>
              {test.description && <p className="learn-wrap">{test.description}</p>}
              <p className="learn-subtle">
                {t.testMeta(test.questionCount, test.submissionCount)} ·{" "}
                {test.due_date ? t.due(dateLabel(test.due_date, true)) : t.noDue}
                {test.time_limit_mins ? ` · ${t.minutesUnit(test.time_limit_mins)}` : ""}
              </p>
              <div className="learn-actions">
                {!test.is_published && <Publish id={test.id} />}
                <Link className="learn-link" href={gradingHref}>
                  {t.gradeLink}
                </Link>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
