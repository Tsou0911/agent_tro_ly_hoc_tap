"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BookOpen, ClipboardCheck, Lock, RotateCcw, Search, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import { SELF_LEARN_LANGUAGES, type SelfLearnLanguageCode } from "@/lib/languages";
import { CEFR_LEVELS, HSK_LEVELS } from "@/lib/exercise/taxonomy";
import { forgetDraft, QuestionRunner, readDraft, type ExamDraft } from "./question-runner";
import {
  acceptedText,
  gradeLabel,
  type ExerciseSetView,
  type KnowledgeItemView,
  type MistakeItemView,
  type QuestionView,
  type SelfLearnAskResponse,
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
  const [activeSet, setActiveSet] = useState<{ exam: number; set: ExerciseSetView; questions: QuestionView[]; unseenLeft: number; draft?: ExamDraft } | null>(null);

  const opening = useRef(0); // the newest request for an exam; leaving also makes older ones stale

  const loads = useRef(0); // the newest request for a list
  const scrollTo = useRef<string | null>(null); // the note a link asked for

  // Review mode
  const [mistakes, setMistakes] = useState<MistakeItemView[]>([]);

  // Tier 2 explicit Mewmew ask in Learn mode
  const [openKbAsk, setOpenKbAsk] = useState<Record<string, boolean>>({});
  const [kbAskInput, setKbAskInput] = useState<Record<string, string>>({});
  const [kbAskPending, setKbAskPending] = useState<Record<string, boolean>>({});
  const [kbAskError, setKbAskError] = useState<Record<string, string>>({});
  const [kbAskReplies, setKbAskReplies] = useState<Record<string, SelfLearnAskResponse>>({});

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const levels = language === "zh-CN" ? HSK_LEVELS : CEFR_LEVELS;

  /** Loads one list. Only the newest request may change the screen, and a failed one leaves the list empty. */
  const load = useCallback(async (path: string, apply: (data: { items?: KnowledgeItemView[]; sets?: ExerciseSetView[]; mistakes?: MistakeItemView[] }) => void) => {
    const turn = ++loads.current;
    opening.current += 1;
    setLoading(true);
    setError("");
    apply({});
    try {
      const res = await fetch(`/api/self-learn/${path}`);
      if (res.status === 423) {
        setLocked(true);
        return;
      }
      const data = await res.json();
      if (turn !== loads.current) return;
      if (res.ok) apply(data);
      else setError(data?.error || S.loadError);
    } catch {
      if (turn === loads.current) setError(S.loadError);
    } finally {
      if (turn === loads.current) setLoading(false);
    }
  }, [S.loadError]);

  const loadReview = useCallback((lang: SelfLearnLanguageCode) =>
    load(`attempts?${new URLSearchParams({ mistakes: "1", language: lang })}`, (data) => setMistakes(data.mistakes ?? [])), [load]);

  useEffect(() => {
    if (locked) return;
    const qs = new URLSearchParams({ language });
    if (level) qs.set("level", level);
    if (mode === "learn") {
      qs.set("limit", KNOWLEDGE_LIMIT);
      if (appliedQuery) qs.set("q", appliedQuery);
      void load(`knowledge?${qs}`, (data) => setKnowledgeItems(data.items ?? []));
    } else if (mode === "review") void loadReview(language);
    else {
      qs.set("mode", mode);
      void load(`exercises?${qs}`, (data) => setSets(data.sets ?? []));
    }
  }, [locked, mode, language, level, appliedQuery, load, loadReview]);

  // Once the linked note is on screen, go to it (one time per link).
  useEffect(() => {
    const card = scrollTo.current && document.getElementById(`kb-${scrollTo.current}`);
    if (!card) return;
    scrollTo.current = null;
    card.scrollIntoView({ block: "start" });
  }, [knowledgeItems, loading, activeSet]);

  /** Opens one note in Learn; the filters are cleared because they may hide it. */
  function showKnowledge(id: string) {
    scrollTo.current = id;
    setHighlightedKbId(id);
    setCategory("");
    setLevel("");
    setSearchText("");
    setAppliedQuery("");
    setMode("learn");
  }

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
      if (turn !== opening.current) return;
      if (!res.ok) {
        setError(data?.error || S.loadError);
        return;
      }
      setActiveSet((prev) => ({ exam: (prev?.exam ?? 0) + 1, set: data.set, questions: data.questions ?? [], unseenLeft: data.unseen_left ?? 0 }));
    } catch {
      if (turn === opening.current) setError(S.loadError);
    } finally {
      if (turn === opening.current) setLoading(false);
    }
  }

  async function handleAskOnKnowledge(item: KnowledgeItemView) {
    const prompt = (kbAskInput[item.id] ?? "").trim();
    if (!prompt) return;
    setKbAskPending((p) => ({ ...p, [item.id]: true }));
    setKbAskError((p) => ({ ...p, [item.id]: "" }));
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
      if (res.ok) setKbAskReplies((p) => ({ ...p, [item.id]: data as SelfLearnAskResponse }));
      else setKbAskError((p) => ({ ...p, [item.id]: data?.error || S.loadError }));
    } catch {
      setKbAskError((p) => ({ ...p, [item.id]: S.loadError }));
    } finally {
      setKbAskPending((p) => ({ ...p, [item.id]: false }));
    }
  }

  // An exam left by a reload or by the exam lock comes back with its answers. In an effect: the server has no sessionStorage.
  useEffect(() => {
    const draft = readDraft(userId);
    if (!draft) return;
    setLanguage(draft.set.language);
    setActiveSet((prev) => prev ?? { exam: 0, set: draft.set, questions: draft.questions, unseenLeft: draft.unseenLeft, draft });
  }, [userId]);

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
        draft={activeSet.draft}
        userId={userId}
        restarting={loading}
        restartError={error}
        onRestart={(attemptId) => void openExerciseSet(activeSet.set.id, attemptId)}
        onBack={() => {
          opening.current += 1;
          setLoading(false);
          setError("");
          forgetDraft(userId);
          setActiveSet(null);
          if (mode === "review") void loadReview(language);
        }}
        onLocked={() => setLocked(true)}
        onInspectKnowledge={(kbId) => {
          opening.current += 1;
          setActiveSet(null);
          showKnowledge(kbId);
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
                aria-pressed={active}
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
            aria-pressed={level === ""}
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
              aria-pressed={level === lvl}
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
              aria-label={S.searchPlaceholder}
              className="min-h-[44px] flex-1 rounded-md border border-[color:var(--line-field)] bg-background px-3 py-2 text-sm"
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
          ) : error && knowledgeItems.length === 0 ? null : knowledgeItems.length === 0 ? (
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
                    id={`kb-${item.id}`}
                    className={`learn-box flex flex-col justify-between gap-3 ${isHighlighted ? "ring-2 ring-primary" : ""}`}
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="learn-badge">{item.display_level}</span>
                        <span className="learn-badge">{item.topic}</span>
                      </div>
                      <h3 className="text-base font-semibold">{item.title_vi}</h3>
                      {item.title_target && <p className="text-sm font-medium text-primary" lang={item.language}>{item.title_target}</p>}
                      <p className="text-sm">{item.summary_vi}</p>
                      <p className="learn-subtle whitespace-pre-line">{item.body_vi}</p>
                      {Array.isArray(item.examples) && item.examples.length > 0 && (
                        <ul className="space-y-1 rounded-md bg-muted/40 p-2 text-sm">
                          {item.examples.map((ex, i) => (
                            <li key={i}>
                              <strong lang={item.language}>{ex.target}</strong>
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
                              aria-label={S.tier2Placeholder}
                              maxLength={1200}
                              className="min-h-[44px] flex-1 rounded-md border border-[color:var(--line-field)] bg-background px-3 py-2 text-sm"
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
                          {kbAskError[item.id] && <p className="learn-msg" data-error="true" role="alert">{kbAskError[item.id]}</p>}
                          <div role="status">{kbAskReplies[item.id] && (
                            <div className="space-y-1">
                              <span className="learn-badge" data-tone={kbAskReplies[item.id].type === "no_ai" ? "warn" : "ok"}>
                                {kbAskReplies[item.id].type === "no_ai" ? S.tier2NoAiBadge : S.tier2AiBadge}
                              </span>
                              <p className="learn-wrap text-sm whitespace-pre-line">{kbAskReplies[item.id].answer}</p>
                              {kbAskReplies[item.id].sources?.length > 0 && <p className="learn-subtle">{S.askSources(kbAskReplies[item.id].sources.map((s) => s.title_vi).join(" · "))}</p>}
                            </div>
                          )}</div>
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
          ) : error && sets.length === 0 ? null : sets.length === 0 ? (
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
          ) : error && mistakes.length === 0 ? null : mistakes.length === 0 ? (
            <div className="learn-box">
              <p className="learn-subtle">{S.emptyReview}</p>
            </div>
          ) : (
            <div className="learn-list">
              {mistakes.map((m) => {
                const prevText = Array.isArray(m.submitted_answer) ? acceptedText(m.question.question_type, m.question.language, m.submitted_answer) : m.submitted_answer;
                const accepted = m.graded_snapshot?.accepted_answers ?? [];
                return (
                  <article key={m.id} className="learn-box space-y-2">
                    <div className="learn-row">
                      <span className="learn-badge">{m.question.display_level}</span>
                      <span className="learn-badge" data-tone={m.grade_status === "partially_correct" ? "warn" : "bad"}>
                        {gradeLabel(m.question.question_type, m.grade_status)}
                      </span>
                    </div>
                    {m.exercise_set_title && <p className="learn-subtle">{m.exercise_set_title}</p>}
                    {m.question.passage && <p className="learn-wrap learn-subtle">{m.question.passage}</p>}
                    <p className="font-medium">{m.question.prompt_vi}</p>
                    {m.question.prompt_target && <p className="font-semibold" lang={m.question.language}>{m.question.prompt_target}</p>}
                    <p className="text-sm">
                      <strong>{S.reviewYourAnswer}:</strong> {prevText || "—"}
                    </p>
                    {accepted.length > 0 && (
                      <p className="text-sm">
                        <strong>{m.question.question_type === "open_response" ? S.open.model : S.reviewCorrectAnswer}:</strong> {acceptedText(m.question.question_type, m.question.language, accepted)}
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
                          onClick={() => showKnowledge(m.question.knowledge_item_id!)}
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
