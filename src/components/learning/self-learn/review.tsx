"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Layers, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DEFAULT_DRAW } from "@/lib/exercise/draw";
import type { Track } from "@/lib/exercise/practice";
import { getActiveLocale } from "@/lib/i18n";
import { vi } from "@/lib/i18n/vi";
import { acceptedText, gradeLabel, type MistakeItemView, type PracticeData, type PracticeItem } from "./types";

interface ReviewProps {
  language: string;
  track: Track;
  data: PracticeData;
  busy: boolean;
  itemHref: (item: PracticeItem) => string;
  onExercise: (review: "due" | "mistakes") => void;
  onCards: (words: PracticeItem[]) => void;
  onLocked: () => void;
}

/** The review of one part only: what is due, where the mistakes gather, and the wrong answers with their explanations. */
export function Review({ language, track, data, busy, itemHref, onExercise, onCards, onLocked }: ReviewProps) {
  const S = vi.selfLearn;
  const [mistakes, setMistakes] = useState<MistakeItemView[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let left = false;
    void (async () => {
      try {
        const res = await fetch(`/api/self-learn/attempts?${new URLSearchParams({ mistakes: "1", language, track })}`);
        if (left) return;
        if (res.status === 423) return onLocked();
        const body = await res.json();
        if (left) return;
        if (res.ok) setMistakes(body.mistakes ?? []);
        else setError(body?.error || S.loadError);
      } catch {
        if (!left) setError(S.loadError);
      }
    })();
    return () => { left = true; };
  }, [language, track, onLocked, S.loadError]);

  const due = data.items.filter((item) => item.due).sort((a, b) => Number(b.stage === "weak") - Number(a.stage === "weak"));
  const next = data.items.flatMap((item) => (item.due_at && !item.due ? item.due_at : [])).sort()[0];
  const itemById = new Map(data.items.map((item) => [item.id, item]));
  const spots = new Map<string, number>();
  for (const m of mistakes ?? []) if (m.question.knowledge_item_id) spots.set(m.question.knowledge_item_id, (spots.get(m.question.knowledge_item_id) ?? 0) + 1);
  const weakSpots = [...spots].sort((a, b) => b[1] - a[1]).slice(0, 5).flatMap(([id, count]) => { const item = itemById.get(id); return item ? [{ item, count }] : []; });

  return (
    <div className="learn-list">
      <section className="learn-box space-y-3">
        <h2>{S.review[track]}</h2>
        <p className="learn-subtle">{S.reviewHow[track]}</p>
        <div className="flex flex-wrap gap-2">
          {(["weak", "learning", "strong", "new"] as const).map((stage) => (
            <span key={stage} className="learn-badge" data-tone={stage === "weak" ? "bad" : stage === "learning" ? "warn" : stage === "strong" ? "ok" : undefined}>
              {S.stages[stage]}: {data.items.filter((item) => item.stage === stage).length}
            </span>
          ))}
        </div>
        <p>{due.length > 0 ? S.dueCount[track](due.length) : S.noDue}{due.length === 0 && next && ` ${S.nextDue(new Date(next).toLocaleDateString(getActiveLocale()))}`}</p>
        <div className="flex flex-wrap gap-2">
          {due.length > 0 && (track === "vocab"
            ? <Button type="button" className="min-h-[44px]" onClick={() => onCards(due.slice(0, 20))}><Layers size={16} aria-hidden="true" /> {S.reviewCards(Math.min(due.length, 20))}</Button>
            : <Button type="button" className="min-h-[44px]" disabled={busy} onClick={() => onExercise("due")}>{S.startReview}</Button>)}
          {data.mistakes > 0 && (
            <Button type="button" variant="outline" className="min-h-[44px]" disabled={busy} onClick={() => onExercise("mistakes")}>
              <RotateCcw size={16} aria-hidden="true" /> {S.practiceMistakes(Math.min(data.mistakes, DEFAULT_DRAW))}
            </Button>
          )}
        </div>
      </section>

      {weakSpots.length > 0 && (
        <section className="learn-box space-y-2">
          <h2>{S.weakSpots}</h2>
          <ul className="space-y-1">
            {weakSpots.map(({ item, count }) => (
              <li key={item.id}><Link className="inline-flex min-h-[44px] items-center underline" href={itemHref(item)}>{S.weakSpot(item.title_vi, count)}</Link></li>
            ))}
          </ul>
        </section>
      )}

      <section className="learn-list">
        <h2 className="text-lg font-semibold">{S.mistakesTitle}</h2>
        {error ? <p className="learn-msg" data-error="true" role="alert">{error}</p>
          : mistakes === null ? <p className="learn-subtle">{S.loading}</p>
          : mistakes.length === 0 ? <p className="learn-box learn-subtle">{S.emptyReview}</p>
          : mistakes.map((m) => {
            const { question: q, graded_snapshot: graded } = m;
            const mine = Array.isArray(m.submitted_answer) ? acceptedText(q.question_type, q.language, m.submitted_answer) : m.submitted_answer;
            const item = q.knowledge_item_id && itemById.get(q.knowledge_item_id);
            return (
              <article key={m.id} className="learn-box space-y-2">
                <div className="learn-row">
                  <span className="learn-badge">{q.display_level}</span>
                  <span className="learn-badge" data-tone={m.grade_status === "partially_correct" ? "warn" : "bad"}>{gradeLabel(q.question_type, m.grade_status)}</span>
                </div>
                {q.passage && <p className="learn-wrap learn-subtle">{q.passage}</p>}
                <p className="font-medium">{q.prompt_vi}</p>
                {q.prompt_target && <p className="font-semibold" lang={q.language}>{q.prompt_target}</p>}
                <p className="text-sm"><strong>{S.reviewYourAnswer}:</strong> {mine || "—"}</p>
                {graded?.accepted_answers?.length ? <p className="text-sm"><strong>{S.reviewCorrectAnswer}:</strong> {acceptedText(q.question_type, q.language, graded.accepted_answers)}</p> : null}
                {graded?.static_explanation_vi && <p className="learn-feedback whitespace-pre-line" data-tone="ok">{graded.static_explanation_vi}</p>}
                {item && <Link className="inline-flex min-h-[44px] items-center text-sm underline" href={itemHref(item)}>{S.tier0KnowledgeLink}: {item.title_vi}</Link>}
              </article>
            );
          })}
      </section>
    </div>
  );
}
