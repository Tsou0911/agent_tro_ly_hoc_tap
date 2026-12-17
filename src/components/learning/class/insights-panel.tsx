"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import type { ContentInsights } from "@/lib/progress/insights";
import { Notice, request, useAction } from "../client";

const t = vi.contentInsights;

/** M8-12: the most-cited material chunks of the last 7 days (counts only, never who asked). */
export function InsightsPanel({ groupId }: { groupId: string }) {
  const op = useAction();
  const [data, setData] = useState<ContentInsights | null>(null);
  return (
    <section className="learn-box">
      <h2>{t.heading}</h2>
      <p className="learn-subtle">{t.intro}</p>
      <div>
        <Button type="button" variant="outline" disabled={op.pending}
          onClick={() => void op.run(async () => setData(await request<ContentInsights>(`insights?group_id=${groupId}`, undefined, "GET")), "", false)}>
          {op.pending ? vi.common.processing : t.load}
        </Button>
      </div>
      <Notice notice={op.notice} />
      {data?.hidden && <p className="learn-subtle">{t.hidden(data.students)}</p>}
      {data && !data.hidden && (
        <>
          <p>{t.summary(data.questions, data.escalated)}</p>
          {data.top.length ? (
            <ol className="learn-list">
              {data.top.map((row) => (
                <li key={`${row.title}-${row.chunkIndex}`} className="learn-row">
                  <span>{t.source(row.title, row.chunkIndex)}{row.page ? ` · ${t.page(row.page)}` : ""}</span>
                  <span className="learn-badge">{t.counts(row.asks, row.students)}</span>
                </li>
              ))}
            </ol>
          ) : <p className="learn-subtle">{t.empty}</p>}
        </>
      )}
    </section>
  );
}
