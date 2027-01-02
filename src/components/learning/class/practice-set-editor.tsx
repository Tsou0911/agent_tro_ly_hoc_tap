"use client";

import { useState } from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import type { PracticeKeywordItem, PracticeQuestionType, PracticeQuestionWithAnswer } from "@/lib/ai/practice-set";
import type { PracticeSetKind, PracticeSetStatus } from "@/types/database";
import { Notice, request, useAction } from "../client";
import type { PracticeSetSummary } from "./types";

const t = vi.practiceSets;
const MAX: Record<PracticeSetKind, number> = { questions: 20, keywords: 40 }; // same limits as the API

type LoadedSet<T> = { id: string; kind: PracticeSetKind; status: PracticeSetStatus; items: T[]; updated_at: string };
type GetResponse = {
  partCount: number;
  questions: LoadedSet<PracticeQuestionWithAnswer> | null;
  keywords: LoadedSet<PracticeKeywordItem> | null;
};

/** M9-03 B: teacher generates (1 SMART call), reviews/edits, publishes or deletes shared reading practice sets. */
export function PracticeSetEditor({
  groupId,
  materialId,
  summary,
}: {
  groupId: string;
  materialId: string;
  summary?: PracticeSetSummary;
}) {
  const op = useAction();
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<PracticeSetKind>("questions");
  const [partCount, setPartCount] = useState(1);
  const [part, setPart] = useState(0);
  const [qStatus, setQStatus] = useState<PracticeSetStatus | null>(summary?.questionsStatus ?? null);
  const [kStatus, setKStatus] = useState<PracticeSetStatus | null>(summary?.keywordsStatus ?? null);
  const [questions, setQuestions] = useState<PracticeQuestionWithAnswer[]>([]);
  const [keywords, setKeywords] = useState<PracticeKeywordItem[]>([]);
  const [info, setInfo] = useState("");

  async function load() {
    const data = await request<GetResponse>(
      `practice-sets?${new URLSearchParams({ group_id: groupId, material_id: materialId })}`,
      undefined,
      "GET",
    );
    setPartCount(Math.max(1, data.partCount));
    setQuestions(data.questions?.items ?? []);
    setQStatus(data.questions?.status ?? null);
    setKeywords(data.keywords?.items ?? []);
    setKStatus(data.keywords?.status ?? null);
    setLoaded(true);
  }

  async function generate(kind: PracticeSetKind) {
    setInfo("");
    const res = await request<{ items: (PracticeQuestionWithAnswer | PracticeKeywordItem)[]; added: number; dropped: number; unchecked?: number }>(
      "practice-sets",
      { group_id: groupId, material_id: materialId, kind, part },
      "POST",
    );
    // New ids: the server numbers after the saved items and does not know the unsaved ones here.
    const textOf = (item: PracticeQuestionWithAnswer | PracticeKeywordItem) => ("term" in item ? item.term : item.prompt).trim().toLowerCase();
    const current = kind === "questions" ? questions : keywords;
    const here = new Set(current.map(textOf));
    const items = res.items.filter((item) => !here.has(textOf(item))).slice(0, MAX[kind] - current.length)
      .map((item) => ({ ...item, id: `${kind[0]}_${crypto.randomUUID().slice(0, 6)}` }));
    if (kind === "questions") setQuestions((prev) => [...prev, ...(items as PracticeQuestionWithAnswer[])]);
    else setKeywords((prev) => [...prev, ...(items as PracticeKeywordItem[])]);
    setInfo([t.generated(items.length, res.dropped), res.unchecked ? vi.tests.draft.unchecked(res.unchecked) : ""].filter(Boolean).join(" "));
  }

  async function save(kind: PracticeSetKind, status: PracticeSetStatus) {
    const cleanQuestions = questions.map((q) => ({
      ...q,
      options: q.question_type === "mcq" ? q.options.map((o) => o.trim()).filter(Boolean) : [],
    }));
    const payload = kind === "questions"
      ? { group_id: groupId, material_id: materialId, kind: "questions" as const, status, items: cleanQuestions }
      : { group_id: groupId, material_id: materialId, kind: "keywords" as const, status, items: keywords };
    const res = await request<{ set: LoadedSet<PracticeQuestionWithAnswer | PracticeKeywordItem> }>("practice-sets", payload, "PUT");
    setInfo(""); // it said "not saved yet"
    if (kind === "questions") {
      setQuestions(res.set.items as PracticeQuestionWithAnswer[]);
      setQStatus(res.set.status);
    } else {
      setKeywords(res.set.items as PracticeKeywordItem[]);
      setKStatus(res.set.status);
    }
  }

  async function remove(kind: PracticeSetKind) {
    setInfo("");
    await request("practice-sets", { group_id: groupId, material_id: materialId, kind }, "DELETE");
    if (kind === "questions") {
      setQuestions([]);
      setQStatus(null);
    } else {
      setKeywords([]);
      setKStatus(null);
    }
  }

  function addQuestion() {
    const id = `q_${crypto.randomUUID().slice(0, 6)}`;
    setQuestions((prev) => [...prev, { id, question_type: "short_answer", prompt: "", options: [], answer: "", chunk_index: 1 }]);
  }

  function addKeyword() {
    const id = `k_${crypto.randomUUID().slice(0, 6)}`;
    setKeywords((prev) => [...prev, { id, term: "", meaning_vi: "", chunk_index: 1 }]);
  }

  const qCount = loaded ? questions.length : (summary?.questionsCount ?? 0);
  const kCount = loaded ? keywords.length : (summary?.keywordsCount ?? 0);
  const currentStatus = tab === "questions" ? qStatus : kStatus;
  const currentCount = tab === "questions" ? questions.length : keywords.length;

  return (
    <details
      className="learn-details"
      onToggle={(e) => {
        if (e.currentTarget.open && !loaded && !op.pending) void op.run(load, "", false);
      }}
    >
      <summary>
        {t.heading} —{" "}
        <span className="learn-subtle">
          {t.summary(
            qCount,
            qStatus ? t.status[qStatus] : null,
            kCount,
            kStatus ? t.status[kStatus] : null,
          )}
        </span>
      </summary>

      <div className="learn-form">
        <div className="learn-actions">
          <Button type="button" size="sm" variant={tab === "questions" ? "default" : "outline"} onClick={() => setTab("questions")}>
            {t.questionsTab} ({qCount})
          </Button>
          <Button type="button" size="sm" variant={tab === "keywords" ? "default" : "outline"} onClick={() => setTab("keywords")}>
            {t.keywordsTab} ({kCount})
          </Button>
        </div>

        {partCount > 1 && (
          <label>
            {t.partLabel}
            <select value={part} onChange={(e) => setPart(Number(e.target.value))}>
              {Array.from({ length: partCount }, (_, i) => (
                <option key={i} value={i}>{vi.reading.part(i + 1, partCount)}</option>
              ))}
            </select>
          </label>
        )}

        <div className="learn-actions">
          {!loaded && !op.pending && (
            <Button type="button" size="sm" variant="outline" onClick={() => void op.run(load, "", false)}>
              {vi.commonUi.retry}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!loaded || op.pending || currentCount >= MAX[tab]}
            onClick={() => void op.run(() => generate(tab), "", false)}
          >
            <Sparkles size={15} />
            {op.pending ? vi.common.processing : tab === "questions" ? t.generateQuestions : t.generateKeywords}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!loaded || op.pending || currentCount >= MAX[tab]}
            onClick={() => (tab === "questions" ? addQuestion() : addKeyword())}
          >
            <Plus size={15} />
            {tab === "questions" ? t.addQuestion : t.addKeyword}
          </Button>
        </div>

        {tab === "questions" ? (
          questions.length === 0 ? (
            <p className="learn-subtle">{t.emptyQuestions}</p>
          ) : (
            <div className="learn-list">
              {questions.map((q, index) => (
                <div className="learn-item" key={q.id}>
                  <div className="learn-form">
                    <div className="learn-row">
                      <label>
                        {t.type}
                        <select
                          value={q.question_type}
                          onChange={(e) => {
                            const nextType = e.target.value as PracticeQuestionType;
                            setQuestions((list) =>
                              list.map((item, i) => (i === index ? { ...item, question_type: nextType, options: nextType === "mcq" ? item.options : [] } : item)),
                            );
                          }}
                        >
                          <option value="mcq">{t.types.mcq}</option>
                          <option value="short_answer">{t.types.short_answer}</option>
                        </select>
                      </label>
                      <label>
                        {t.chunk}
                        <input
                          type="number"
                          min={1}
                          value={q.chunk_index}
                          onChange={(e) => {
                            const val = Math.max(1, Number(e.target.value) || 1);
                            setQuestions((list) => list.map((item, i) => (i === index ? { ...item, chunk_index: val } : item)));
                          }}
                        />
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={t.removeItem}
                        onClick={() => setQuestions((list) => list.filter((_, i) => i !== index))}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                    <label>
                      {t.prompt}
                      <textarea
                        rows={2}
                        maxLength={2000}
                        value={q.prompt}
                        onChange={(e) => setQuestions((list) => list.map((item, i) => (i === index ? { ...item, prompt: e.target.value } : item)))}
                      />
                    </label>
                    {q.question_type === "mcq" && (
                      <label>
                        {t.options}
                        <textarea
                          rows={3}
                          value={q.options.join("\n")}
                          onChange={(e) => {
                            const opts = e.target.value.split("\n");
                            setQuestions((list) => list.map((item, i) => (i === index ? { ...item, options: opts } : item)));
                          }}
                        />
                      </label>
                    )}
                    <label>
                      {t.answer}
                      <input
                        maxLength={500}
                        value={q.answer}
                        onChange={(e) => setQuestions((list) => list.map((item, i) => (i === index ? { ...item, answer: e.target.value } : item)))}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : keywords.length === 0 ? (
          <p className="learn-subtle">{t.emptyKeywords}</p>
        ) : (
          <div className="learn-list">
            {keywords.map((k, index) => (
              <div className="learn-item" key={k.id}>
                <div className="learn-form">
                  <div className="learn-row">
                    <label>
                      {t.term}
                      <input
                        maxLength={120}
                        value={k.term}
                        onChange={(e) => setKeywords((list) => list.map((item, i) => (i === index ? { ...item, term: e.target.value } : item)))}
                      />
                    </label>
                    <label>
                      {t.meaning}
                      <input
                        maxLength={200}
                        value={k.meaning_vi}
                        onChange={(e) => setKeywords((list) => list.map((item, i) => (i === index ? { ...item, meaning_vi: e.target.value } : item)))}
                      />
                    </label>
                    <label>
                      {t.chunk}
                      <input
                        type="number"
                        min={1}
                        value={k.chunk_index}
                        onChange={(e) => {
                          const val = Math.max(1, Number(e.target.value) || 1);
                          setKeywords((list) => list.map((item, i) => (i === index ? { ...item, chunk_index: val } : item)));
                        }}
                      />
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={t.removeItem}
                      onClick={() => setKeywords((list) => list.filter((_, i) => i !== index))}
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="learn-actions">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!loaded || op.pending}
            onClick={() => void op.run(() => save(tab, currentStatus ?? "draft"), t.saved, false)}
          >
            {currentStatus === "published" ? t.saveChanges : t.saveDraft}
          </Button>
          {currentStatus === "published" ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!loaded || op.pending}
              onClick={() => void op.run(() => save(tab, "draft"), t.unpublished, false)}
            >
              {t.unpublish}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={!loaded || op.pending || currentCount === 0}
              onClick={() => void op.run(() => save(tab, "published"), t.published, false)}
            >
              {t.publish}
            </Button>
          )}
          {currentStatus !== null && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!loaded || op.pending}
              onClick={() => {
                if (!window.confirm(t.confirmRemove)) return;
                void op.run(() => remove(tab), t.removed, false);
              }}
            >
              <Trash2 size={14} />
              {t.removeSet}
            </Button>
          )}
        </div>
        {info && <p className="learn-msg" role="status">{info}</p>}
        <Notice notice={op.notice} />
      </div>
    </details>
  );
}
