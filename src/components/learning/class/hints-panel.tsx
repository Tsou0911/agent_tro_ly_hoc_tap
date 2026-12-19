"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import { Notice, request, Submit, useAction } from "../client";
import { Empty } from "../common";
import type { GroupHintItem, GroupMaterialItem, GroupQuestionItem } from "./types";

const t = vi.hints;

/** M9-02b: hints Mewmew shows as written when they match the exercise, and uses to explain when the student asks. */
export function HintsPanel({ groupId, hints, materials, questions }: {
  groupId: string; hints: GroupHintItem[]; materials: GroupMaterialItem[]; questions: GroupQuestionItem[];
}) {
  const op = useAction();
  const [body, setBody] = useState("");
  const [target, setTarget] = useState(""); // "", "material_id:<id>" or "question_id:<id>"
  const label = (hint: GroupHintItem) =>
    hint.question_id ? questions.find((q) => q.id === hint.question_id)?.label ?? t.questions
      : hint.material_id ? materials.find((m) => m.id === hint.material_id)?.title ?? t.materials : t.wholeClass;

  return (
    <section className="learn-box">
      <h2>{t.heading(hints.length)}</h2>
      <p className="learn-subtle">{t.intro}</p>
      <form className="learn-form" onSubmit={(e) => {
        e.preventDefault();
        const [field, id] = target.split(":");
        void op.run(async () => {
          await request("hints", { group_id: groupId, body, ...(id && { [field]: id }) });
          setBody("");
        }, t.added);
      }}>
        <label>{t.body}<textarea required rows={3} maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} /></label>
        <label>{t.target}
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">{t.wholeClass}</option>
            {materials.length > 0 && <optgroup label={t.materials}>{materials.map((m) => <option key={m.id} value={`material_id:${m.id}`}>{m.title}</option>)}</optgroup>}
            {questions.length > 0 && <optgroup label={t.questions}>{questions.map((q) => <option key={q.id} value={`question_id:${q.id}`}>{q.label}</option>)}</optgroup>}
          </select>
        </label>
        <Submit pending={op.pending}>{t.add}</Submit>
      </form>
      <Notice notice={op.notice} />
      {hints.length === 0 ? <Empty title={t.empty} /> : hints.map((hint) => (
        <article key={hint.id} className="learn-item">
          <div className="learn-row">
            <span className="learn-badge">{label(hint)}</span>
            <Button type="button" variant="outline" disabled={op.pending} aria-label={t.removeLabel(hint.body.slice(0, 60))}
              onClick={() => void op.run(async () => { await request("hints", { id: hint.id }, "DELETE"); }, t.removed)}>{t.remove}</Button>
          </div>
          <p className="learn-wrap">{hint.body}</p>
        </article>
      ))}
    </section>
  );
}
