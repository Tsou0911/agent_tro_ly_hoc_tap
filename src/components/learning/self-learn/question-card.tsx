"use client";
import { useState } from "react";
import { BookOpen, CheckCircle2, Flag, HelpCircle, RotateCcw, Sparkles, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import { StudyText } from "./study-text";
import type { GradedQuestionResultView, QuestionView, SelfLearnAskResponse } from "./types";

export type Answer = string | string[];

interface QuestionCardProps {
  question: QuestionView;
  number: number;
  answer: Answer | undefined;
  flagged: boolean;
  /** Set once the exam is graded. */
  result: GradedQuestionResultView | undefined;
  /** No more changes: being submitted or graded. */
  locked: boolean;
  storageKey: string;
  canTranslate: boolean;
  onAnswer: (answer: Answer) => void;
  onFlag: () => void;
  onNote: (phrase: string) => boolean;
  onLocked: () => void;
  onInspectKnowledge: (knowledgeItemId: string) => void;
}

/** One question of the exam with its answer field and, after grading, its explanation and "ask Mewmew". */
export function QuestionCard({ question: q, number, answer, flagged, result, locked, storageKey, canTranslate, onAnswer, onFlag, onNote, onLocked, onInspectKnowledge }: QuestionCardProps) {
  const S = vi.selfLearn;
  const [openExplain, setOpenExplain] = useState(false);
  const [openDistractor, setOpenDistractor] = useState(false);
  const [openAsk, setOpenAsk] = useState(false);
  const [askInput, setAskInput] = useState("");
  const [askPending, setAskPending] = useState(false);
  const [askReply, setAskReply] = useState<SelfLearnAskResponse | null>(null);
  const [askError, setAskError] = useState("");

  const selectedTokens = Array.isArray(answer) ? answer : [];
  const tone = result
    ? result.grade_status === "correct"
      ? "ok"
      : result.grade_status === "partially_correct"
        ? "warn"
        : "bad"
    : undefined;

  async function handleAsk() {
    const prompt = askInput.trim();
    if (!prompt) return;
    setAskPending(true);
    setAskError("");
    try {
      const res = await fetch("/api/self-learn/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: q.language,
          level: q.display_level,
          knowledge_item_id: q.knowledge_item_id ?? undefined,
          question: prompt,
        }),
      });
      if (res.status === 423) {
        onLocked();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setAskError(data?.error || S.loadError);
        return;
      }
      setAskReply(data as SelfLearnAskResponse);
    } catch {
      setAskError(S.loadError);
    } finally {
      setAskPending(false);
    }
  }

  return (
    <article id={`q-${q.id}`} tabIndex={-1} className="study-question" aria-label={S.questionLabel(number)}>
      <div className="learn-row">
        <strong>{S.questionLabel(number)}</strong>
        {result && (
          <span className="learn-badge inline-flex items-center gap-1" data-tone={tone}>
            {result.grade_status === "correct" ? (
              <CheckCircle2 size={14} aria-hidden="true" />
            ) : (
              <XCircle size={14} aria-hidden="true" />
            )}
            {S.gradeLabels[result.grade_status]}
          </span>
        )}
        {!result && (
          <Button type="button" variant={flagged ? "secondary" : "outline"} size="sm" className="min-h-[44px]" aria-pressed={flagged} onClick={onFlag}>
            <Flag size={14} aria-hidden="true" /> {S.flag}
          </Button>
        )}
      </div>

      {q.audio_url && (
        <audio controls className="mt-2 w-full" src={q.audio_url} />
      )}

      <p className="mt-2 font-medium">{q.prompt_vi}</p>
      {q.prompt_target && (
        <StudyText text={q.prompt_target} lang={q.language} label={S.questionLabel(number)} storageKey={storageKey} onNote={onNote} translate={canTranslate ? { questionId: q.id, onLocked } : undefined} />
      )}

      {/* MCQ or Reading/Listening with options */}
      {(q.question_type === "mcq" || ((q.question_type === "reading" || q.question_type === "listening") && q.options.length > 0)) && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {q.options.map((opt) => {
            const chosen = answer === opt;
            return (
              <button
                key={opt}
                type="button"
                aria-pressed={chosen}
                disabled={locked}
                onClick={() => onAnswer(opt)}
                className={`min-h-[44px] rounded-md border px-3 py-2 text-left text-sm transition ${
                  chosen
                    ? "border-primary bg-primary/10 font-semibold"
                    : "border-border bg-background hover:bg-muted/50"
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>
      )}

      {/* Fill in blank or open-text reading/listening */}
      {(q.question_type === "fill_in_blank" || ((q.question_type === "reading" || q.question_type === "listening") && q.options.length === 0)) && (
        <div className="mt-3">
          <input
            type="text"
            disabled={locked}
            value={typeof answer === "string" ? answer : ""}
            onChange={(e) => onAnswer(e.target.value)}
            aria-label={q.prompt_vi}
                maxLength={1000}
                placeholder={S.typePlaceholder}
            className="min-h-[44px] w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
        </div>
      )}

      {/* Interactive Token-Tap Sentence Ordering (explicit token array, never whitespace-split Chinese) */}
      {q.question_type === "sentence_ordering" && (
        <div className="mt-3 space-y-2">
          <p className="learn-subtle">{S.orderInstruction}</p>
          <div className="min-h-[48px] rounded-md border border-dashed border-border bg-muted/20 p-2">
            <span className="sr-only">{S.orderSelected}</span>
            <div className="flex flex-wrap gap-2">
              {selectedTokens.map((tok, tokIdx) => (
                <button
                  key={`${tok}-${tokIdx}`}
                  type="button"
                  disabled={locked}
                  onClick={() => onAnswer(selectedTokens.filter((_, i) => i !== tokIdx))}
                  className="min-h-[44px] rounded-md border border-primary bg-primary/10 px-3 py-1.5 text-sm font-medium"
                >
                  {tok}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {q.options.map((tok, optIdx) => {
              const totalInOptions = q.options.slice(0, optIdx + 1).filter((t) => t === tok).length;
              const usedCount = selectedTokens.filter((t) => t === tok).length;
              const alreadyUsed = usedCount >= totalInOptions;
              return (
                <button
                  key={`${tok}-${optIdx}`}
                  type="button"
                  disabled={locked || alreadyUsed}
                  onClick={() => onAnswer([...selectedTokens, tok])}
                  className={`min-h-[44px] rounded-md border px-3 py-1.5 text-sm ${
                    alreadyUsed
                      ? "border-border/40 bg-muted/40 text-muted-foreground opacity-50"
                      : "border-border bg-background hover:bg-muted/50"
                  }`}
                >
                  {tok}
                </button>
              );
            })}
            {!locked && selectedTokens.length > 0 && (
              <Button type="button" variant="outline" size="sm" className="min-h-[44px]" onClick={() => onAnswer([])}>
                <RotateCcw size={14} aria-hidden="true" /> {S.orderReset}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Post-submission 3-Tier Personal Tutor UI (Tier 0 Static + Tier 2 Explicit Mewmew) */}
      {result && (
        <div className="mt-4 space-y-2 border-t border-border pt-3">
          <p className="text-sm">
            <strong>{S.reviewCorrectAnswer}:</strong>{" "}
            {q.question_type === "sentence_ordering"
              ? result.accepted_answers.join(q.language === "zh-CN" ? "" : " ")
              : result.accepted_answers.join(" / ")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-[44px]"
              onClick={() => setOpenExplain((open) => !open)}
            >
              <HelpCircle size={15} aria-hidden="true" /> {S.tier0Explain}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-[44px]"
              onClick={() => setOpenDistractor((open) => !open)}
            >
              {S.tier0Distractor}
            </Button>
            {q.knowledge_item_id && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-[44px]"
                onClick={() => onInspectKnowledge(q.knowledge_item_id!)}
              >
                <BookOpen size={15} aria-hidden="true" /> {S.tier0KnowledgeLink}
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-[44px]"
              onClick={() => setOpenAsk((open) => !open)}
            >
              <Sparkles size={15} aria-hidden="true" /> {S.tier2Button}
            </Button>
          </div>

          {openExplain && (
            <p className="learn-feedback" data-tone="ok">{result.static_explanation_vi}</p>
          )}
          {openDistractor && (
            <p className="learn-feedback" data-tone="warn">
              {result.distractor_note_vi || S.tier0NoDistractor}
            </p>
          )}

          {openAsk && (
            <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  aria-label={S.tier2Placeholder}
                  maxLength={1200}
                  value={askInput}
                  onChange={(e) => setAskInput(e.target.value)}
                  placeholder={S.tier2Placeholder}
                  className="min-h-[44px] flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
                <Button
                  type="button"
                  size="sm"
                  className="min-h-[44px]"
                  disabled={askPending}
                  onClick={() => void handleAsk()}
                >
                  {askPending ? S.tier2Sending : S.tier2Send}
                </Button>
              </div>
              {askError && <p className="learn-subtle" role="alert">{askError}</p>}
              {askReply && (
                <div className="space-y-1">
                  <span className="learn-badge" data-tone={askReply.type === "no_ai" ? "warn" : "ok"}>
                    {askReply.type === "no_ai" ? S.tier2NoAiBadge : S.tier2AiBadge}
                  </span>
                  <p className="learn-wrap text-sm whitespace-pre-line">{askReply.answer}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
