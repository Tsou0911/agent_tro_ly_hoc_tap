"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, ClipboardCheck, Lock, RotateCcw, Search, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import { SELF_LEARN_LANGUAGES, type SelfLearnLanguageCode } from "@/lib/languages";
import { CEFR_LEVELS, HSK_LEVELS } from "@/lib/exercise/taxonomy";
import { QuestionRunner } from "./question-runner";
import type {
  ExerciseSetView,
  KnowledgeItemView,
  MistakeItemView,
  QuestionView,
  SelfLearnAskResponse,
} from "./types";

type Mode = "learn" | "practice" | "mock_test" | "review";

// shortcut: loads a whole language (about 110 items) and filters in the browser; page by category when one passes 200.
const KNOWLEDGE_LIMIT = "200";

/** Keeps the order of the list, one heading per level. */
function byLevel<T extends { display_level: string }>(items: T[]) {
  return [...new Set(items.map((item) => item.display_level))].map((level) => ({ level, items: items.filter((item) => item.display_level === level) }));
}

export function SelfLearnWorkspace({ userId, initialLocked = false }: { userId: string; initialLocked?: boolean }) {
  const S = vi.selfLearn;
  const [locked, setLocked] = useState(initialLocked);
  const [language, setLanguage] = useState<SelfLearnLanguageCode>("en-US");
  const [level, setLevel] = useState<string>("");
  const [mode, setMode] = useState<Mode>("learn");
  const [category, setCategory] = useState(""); // a topic in Learn, a skill in the exercise modes

  // Learn mode (Tier 0/1 0-LLM KB search)
  const [searchText, setSearchText] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [knowledgeItems, setKnowledgeItems] = useState<KnowledgeItemView[]>([]);
  const [highlightedKbId, setHighlightedKbId] = useState<string | null>(null);

  // Practice / Mock Test mode
  const [sets, setSets] = useState<ExerciseSetView[]>([]);
  const [activeSet, setActiveSet] = useState<{ exam: number; set: ExerciseSetView; questions: QuestionView[]; unseenLeft: number } | null>(null);

  const opening = useRef(0); // the newest request for an exam; leaving also makes older ones stale

  // Review mode
  const [mistakes, setMistakes] = useState<MistakeItemView[]>([]);

  // Tier 2 explicit Mewmew ask in Learn mode
  const [openKbAsk, setOpenKbAsk] = useState<Record<string, boolean>>({});
  const [kbAskInput, setKbAskInput] = useState<Record<string, string>>({});
  const [kbAskPending, setKbAskPending] = useState<Record<string, boolean>>({});
  const [kbAskReplies, setKbAskReplies] = useState<Record<string, SelfLearnAskResponse>>({});

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const levels = language === "zh-CN" ? HSK_LEVELS : CEFR_LEVELS;

  const loadLearn = useCallback(async (lang: SelfLearnLanguageCode, lvl: string, q: string) => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ language: lang, limit: KNOWLEDGE_LIMIT });
      if (lvl) qs.set("level", lvl);
      if (q) qs.set("q", q);
      const res = await fetch(`/api/self-learn/knowledge?${qs.toString()}`);
      if (res.status === 423) {
        setLocked(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || S.loadError);
        return;
      }
      setKnowledgeItems(data.items ?? []);
    } catch {
      setError(S.loadError);
    } finally {
      setLoading(false);
    }
  }, [S.loadError]);

  const loadSets = useCallback(async (lang: SelfLearnLanguageCode, lvl: string, setModeFilter: "practice" | "mock_test") => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ language: lang, mode: setModeFilter });
      if (lvl) qs.set("level", lvl);
      const res = await fetch(`/api/self-learn/exercises?${qs.toString()}`);
      if (res.status === 423) {
        setLocked(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || S.loadError);
        return;
      }
      setSets(data.sets ?? []);
    } catch {
      setError(S.loadError);
    } finally {
      setLoading(false);
    }
  }, [S.loadError]);

  const loadReview = useCallback(async (lang: SelfLearnLanguageCode) => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ mistakes: "1", language: lang });
      const res = await fetch(`/api/self-learn/attempts?${qs.toString()}`);
      if (res.status === 423) {
        setLocked(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || S.loadError);
        return;
      }
      setMistakes(data.mistakes ?? []);
    } catch {
      setError(S.loadError);
    } finally {
      setLoading(false);
    }
  }, [S.loadError]);

  useEffect(() => {
    if (locked) return;
    if (mode === "learn") void loadLearn(language, level, appliedQuery);
    else if (mode === "practice" || mode === "mock_test") void loadSets(language, level, mode);
    else void loadReview(language);
  }, [locked, mode, language, level, appliedQuery, loadLearn, loadSets, loadReview]);

  /** Draws a new exam from the set, or brings back the questions of one earlier attempt. */
  async function openExerciseSet(setId: string, retryAttemptId?: string) {
    const turn = ++opening.current;
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ set_id: setId });
      if (retryAttemptId) qs.set("retry", retryAttemptId);
      const res = await fetch(`/api/self-learn/exercises?${qs.toString()}`);
      if (res.status === 423) {
        setLocked(true);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || S.loadError);
        return;
      }
      if (turn !== opening.current) return;
      setActiveSet((prev) => ({ exam: (prev?.exam ?? 0) + 1, set: data.set, questions: data.questions ?? [], unseenLeft: data.unseen_left ?? 0 }));
    } catch {
      setError(S.loadError);
    } finally {
      setLoading(false);
    }
  }

  async function handleAskOnKnowledge(item: KnowledgeItemView) {
    const prompt = (kbAskInput[item.id] ?? "").trim();
    if (!prompt) return;
    setKbAskPending((p) => ({ ...p, [item.id]: true }));
    try {
      const res = await fetch("/api/self-learn/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: item.language,
          level: item.display_level,
          knowledge_item_id: item.id,
          question: prompt,
        }),
      });
      if (res.status === 423) {
        setLocked(true);
        return;
      }
      const data = await res.json();
      if (res.ok) {
        setKbAskReplies((p) => ({ ...p, [item.id]: data as SelfLearnAskResponse }));
      }
    } finally {
      setKbAskPending((p) => ({ ...p, [item.id]: false }));
    }
  }

  const labels = new Map<string, string>(
    mode === "learn" ? knowledgeItems.map((item) => [item.topic, item.topic]) : sets.map((s) => [s.skill, S.skills[s.skill] ?? s.skill]),
  );
  const activeCategory = labels.has(category) ? category : ""; // the chosen one may not exist at another level
  const shownItems = knowledgeItems.filter((item) => !activeCategory || item.topic === activeCategory);
  const shownSets = sets.filter((s) => !activeCategory || s.skill === activeCategory);

  if (locked) {
    return (
      <section className="learn-box" role="alert">
        <div className="flex items-start gap-3">
          <Lock size={22} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div className="space-y-2">
            <h2>{S.examLockedTitle}</h2>
            <p className="learn-subtle">{S.examLockedBody}</p>
            <Button asChild size="sm" className="min-h-[44px]">
              <Link href="/student/tests">{S.examLockedCta}</Link>
            </Button>
          </div>
        </div>
      </section>
    );
  }

  if (activeSet) {
    return (
      <QuestionRunner
        key={activeSet.exam}
        set={activeSet.set}
        questions={activeSet.questions}
        unseenLeft={activeSet.unseenLeft}
        userId={userId}
        restarting={loading}
        restartError={error}
        onRestart={(attemptId) => void openExerciseSet(activeSet.set.id, attemptId)}
        onBack={() => {
          opening.current += 1;
          setActiveSet(null);
          if (mode === "review") void loadReview(language);
        }}
        onLocked={() => setLocked(true)}
        onInspectKnowledge={(kbId) => {
          opening.current += 1;
          setActiveSet(null);
          setHighlightedKbId(kbId);
          setCategory("");
          setMode("learn");
        }}
      />
    );
  }

  return (
    <div className="learn-list">
      {/* Language Switcher (strictly selfLearnEnabled: en-US & zh-CN) + Level Filter */}
      <section className="learn-box space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={S.languageLabel}>
          {SELF_LEARN_LANGUAGES.map((entry) => {
            const active = language === entry.code;
            return (
              <Button
                key={entry.code}
                type="button"
                variant={active ? "default" : "outline"}
                size="sm"
                className="min-h-[44px]"
                onClick={() => {
                  setLanguage(entry.code as SelfLearnLanguageCode);
                  setLevel("");
                  setAppliedQuery("");
                  setSearchText("");
                  setHighlightedKbId(null);
                }}
              >
                {vi.languages[entry.code]} ({entry.native})
              </Button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={level === "" ? "default" : "outline"}
            size="sm"
            className="min-h-[44px]"
            onClick={() => setLevel("")}
          >
            {S.levelAll}
          </Button>
          {levels.map((lvl) => (
            <Button
              key={lvl}
              type="button"
              variant={level === lvl ? "default" : "outline"}
              size="sm"
              className="min-h-[44px]"
              onClick={() => setLevel(lvl)}
            >
              {lvl}
            </Button>
          ))}
        </div>

        {/* 4 Modes: Learn, Practice, Mock Test, Review */}
        <div className="flex flex-wrap gap-2 border-t border-border pt-3" role="tablist">
          {(["learn", "practice", "mock_test", "review"] as const).map((m) => (
            <Button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              variant={mode === m ? "default" : "outline"}
              size="sm"
              className="min-h-[44px]"
              onClick={() => setMode(m)}
            >
              {S.modes[m]}
            </Button>
          ))}
        </div>
      </section>

      {error && <p className="learn-subtle" role="alert">{error}</p>}

      {mode !== "review" && !loading && labels.size > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={S.categoryLabel}>
          {[["", S.categoryAll] as const, ...labels].map(([key, label]) => (
            <Button
              key={key}
              type="button"
              variant={activeCategory === key ? "default" : "outline"}
              size="sm"
              className="min-h-[44px]"
              aria-pressed={activeCategory === key}
              onClick={() => setCategory(key)}
            >
              {label}
            </Button>
          ))}
        </div>
      )}

      {/* Mode 1: Learn with 0-LLM Tier 1 search + Tier 2 explicit Mewmew */}
      {mode === "learn" && (
        <section className="learn-list">
          <form
            className="learn-box flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              setAppliedQuery(searchText.trim());
            }}
          >
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={S.searchPlaceholder}
              className="min-h-[44px] flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm"
            />
            <div className="flex gap-2">
              <Button type="submit" size="sm" className="min-h-[44px]">
                <Search size={15} aria-hidden="true" /> {S.searchButton}
              </Button>
              {appliedQuery && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-[44px]"
                  onClick={() => {
                    setSearchText("");
                    setAppliedQuery("");
                  }}
                >
                  {S.clearSearch}
                </Button>
              )}
            </div>
          </form>

          {loading ? (
            <p className="learn-subtle">{S.loading}</p>
          ) : knowledgeItems.length === 0 ? (
            <div className="learn-box">
              <p className="learn-subtle">{S.emptyKnowledge}</p>
            </div>
          ) : (
            byLevel(shownItems).map((group) => (
            <div key={group.level} className="space-y-3">
            <h2 className="text-lg font-semibold">{S.levelHeading(group.level)}</h2>
            <div className="grid gap-3 md:grid-cols-2">
              {group.items.map((item) => {
                const isHighlighted = highlightedKbId === item.id;
                return (
                  <article
                    key={item.id}
                    className={`learn-box flex flex-col justify-between gap-3 ${isHighlighted ? "ring-2 ring-primary" : ""}`}
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="learn-badge">{item.display_level}</span>
                        <span className="learn-badge">{item.topic}</span>
                      </div>
                      <h3 className="text-base font-semibold">{item.title_vi}</h3>
                      {item.title_target && <p className="text-sm font-medium text-primary">{item.title_target}</p>}
                      <p className="text-sm">{item.summary_vi}</p>
                      <p className="learn-subtle whitespace-pre-line">{item.body_vi}</p>
                      {Array.isArray(item.examples) && item.examples.length > 0 && (
                        <ul className="space-y-1 rounded-md bg-muted/40 p-2 text-sm">
                          {item.examples.map((ex, i) => (
                            <li key={i}>
                              <strong>{ex.target}</strong>
                              {ex.pinyin ? <span className="learn-subtle"> ({ex.pinyin})</span> : null}
                              {" — "}
                              <span>{ex.vi}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-2 border-t border-border pt-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="min-h-[44px]"
                        onClick={() => setOpenKbAsk((p) => ({ ...p, [item.id]: !p[item.id] }))}
                      >
                        <Sparkles size={15} aria-hidden="true" /> {S.tier2Button}
                      </Button>

                      {openKbAsk[item.id] && (
                        <div className="space-y-2 rounded-md border border-border bg-muted/30 p-2">
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <input
                              type="text"
                              value={kbAskInput[item.id] ?? ""}
                              onChange={(e) => setKbAskInput((p) => ({ ...p, [item.id]: e.target.value }))}
                              placeholder={S.tier2Placeholder}
                              className="min-h-[44px] flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm"
                            />
                            <Button
                              type="button"
                              size="sm"
                              className="min-h-[44px]"
                              disabled={Boolean(kbAskPending[item.id])}
                              onClick={() => void handleAskOnKnowledge(item)}
                            >
                              {kbAskPending[item.id] ? S.tier2Sending : S.tier2Send}
                            </Button>
                          </div>
                          {kbAskReplies[item.id] && (
                            <div className="space-y-1">
                              <span className="learn-badge" data-tone={kbAskReplies[item.id].type === "no_ai" ? "warn" : "ok"}>
                                {kbAskReplies[item.id].type === "no_ai" ? S.tier2NoAiBadge : S.tier2AiBadge}
                              </span>
                              <p className="learn-wrap text-sm whitespace-pre-line">{kbAskReplies[item.id].answer}</p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
            </div>
            ))
          )}
        </section>
      )}

      {/* Mode 2 & 3: Practice & Mock Test */}
      {(mode === "practice" || mode === "mock_test") && (
        <section className="learn-list">
          {loading ? (
            <p className="learn-subtle">{S.loading}</p>
          ) : sets.length === 0 ? (
            <div className="learn-box">
              <p className="learn-subtle">{S.emptySets}</p>
            </div>
          ) : (
            byLevel(shownSets).map((group) => (
            <div key={group.level} className="space-y-3">
            <h2 className="text-lg font-semibold">{S.levelHeading(group.level)}</h2>
            <div className="grid gap-3 md:grid-cols-2">
              {group.items.map((s) => (
                <article key={s.id} className="learn-box flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="learn-badge">{s.display_level}</span>
                      <span className="learn-badge">{S.estimatedMins(s.estimated_minutes)}</span>
                    </div>
                    <h3 className="text-base font-semibold">{s.title_vi}</h3>
                    {s.description_vi && <p className="learn-subtle">{s.description_vi}</p>}
                  </div>
                  <div>
                    <Button type="button" size="sm" className="min-h-[44px]" onClick={() => void openExerciseSet(s.id)}>
                      <ClipboardCheck size={15} aria-hidden="true" /> {S.startSet}
                    </Button>
                  </div>
                </article>
              ))}
            </div>
            </div>
            ))
          )}
        </section>
      )}

      {/* Mode 4: Review missed questions */}
      {mode === "review" && (
        <section className="learn-list">
          {loading ? (
            <p className="learn-subtle">{S.loading}</p>
          ) : mistakes.length === 0 ? (
            <div className="learn-box">
              <p className="learn-subtle">{S.emptyReview}</p>
            </div>
          ) : (
            <div className="learn-list">
              {mistakes.map((m) => {
                const prevText = Array.isArray(m.submitted_answer) ? m.submitted_answer.join(" ") : m.submitted_answer;
                const accepted = m.graded_snapshot?.accepted_answers ?? [];
                return (
                  <article key={m.id} className="learn-box space-y-2">
                    <div className="learn-row">
                      <span className="learn-badge">{m.question.display_level}</span>
                      <span className="learn-badge" data-tone={m.grade_status === "partially_correct" ? "warn" : "bad"}>
                        {S.gradeLabels[m.grade_status]}
                      </span>
                    </div>
                    {m.exercise_set_title && <p className="learn-subtle">{m.exercise_set_title}</p>}
                    <p className="font-medium">{m.question.prompt_vi}</p>
                    {m.question.prompt_target && <p className="font-semibold">{m.question.prompt_target}</p>}
                    <p className="text-sm">
                      <strong>{S.reviewYourAnswer}:</strong> {prevText || "—"}
                    </p>
                    {accepted.length > 0 && (
                      <p className="text-sm">
                        <strong>{S.reviewCorrectAnswer}:</strong> {accepted.join(m.question.language === "zh-CN" ? "" : " / ")}
                      </p>
                    )}
                    {m.graded_snapshot?.static_explanation_vi && (
                      <p className="learn-feedback" data-tone="ok">{m.graded_snapshot.static_explanation_vi}</p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-[44px]"
                        onClick={() => void openExerciseSet(m.question.exercise_set_id, m.attempt_id)}
                      >
                        <RotateCcw size={15} aria-hidden="true" /> {S.reviewRetryCta}
                      </Button>
                      {m.question.knowledge_item_id && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-[44px]"
                          onClick={() => {
                            setHighlightedKbId(m.question.knowledge_item_id);
                            setCategory("");
                            setMode("learn");
                          }}
                        >
                          <BookOpen size={15} aria-hidden="true" /> {S.tier0KnowledgeLink}
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
