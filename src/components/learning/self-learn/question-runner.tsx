"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Flag, RotateCcw, Shuffle, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MAX_NOTE, noteKey, Notes, useNote } from "@/components/learning/notes";
import { examSections } from "@/lib/exercise/sections";
import { vi } from "@/lib/i18n/vi";
import { ListenPlayer, pauseAudio } from "./listen-player";
import { QuestionCard, type Answer } from "./question-card";
import { StudyText } from "./study-text";
import { gradeLabel, type ExerciseView, type QuestionView, type SubmitAttemptResponse } from "./types";

function formatElapsed(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

const isAnswered = (answer: Answer | undefined) => (Array.isArray(answer) ? answer.length > 0 : Boolean(answer?.trim()));

/** The exam being worked on, kept in this tab: a reload, or an exam lock in the middle, must not lose the answers. */
export interface ExamDraft {
  exercise: ExerciseView;
  questions: QuestionView[];
  unseenLeft: number | null;
  answers: Record<string, Answer>;
  flags: Record<string, boolean>;
  /** What was last sent for grading: if the reply was lost, sending it again must not make a second attempt. */
  sent: { work: string; id: string };
}
const draftKey = (userId: string) => `lc:practice:draft:${userId}`;

export function readDraft(userId: string): ExamDraft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey(userId)) ?? "null") as ExamDraft | null;
    return draft?.exercise?.query && Array.isArray(draft.questions) && draft.answers && draft.flags ? draft : null;
  } catch {
    return null;
  }
}

export function forgetDraft(userId: string) {
  try { sessionStorage.removeItem(draftKey(userId)); } catch { /* Storage is optional. */ }
}

interface QuestionRunnerProps {
  exercise: ExerciseView;
  questions: QuestionView[];
  /** Questions of this lesson or deck the student never met and that are not in this exam; null for a review. */
  unseenLeft: number | null;
  userId: string;
  /** Another exam is being fetched. */
  restarting: boolean;
  restartError: string;
  /** With an attempt id: the same questions again; without: a newly drawn exam. The parent remounts this component. */
  onRestart: (attemptId?: string) => void;
  onBack: () => void;
  onLocked: () => void;
  onInspectKnowledge: (knowledgeItemId: string) => void;
}

/** One exam (S2-06, S2-07): passage beside its questions, question palette, timer, marks and notes. */
export function QuestionRunner({
  exercise, questions, unseenLeft, userId, restarting, restartError, onRestart, onBack, onLocked, onInspectKnowledge,
}: QuestionRunnerProps) {
  const S = vi.selfLearn;
  // Answers from before a reload, or from before the browser's back and forward buttons.
  const [draft] = useState(() => {
    const kept = readDraft(userId);
    return kept?.questions.map((q) => q.id).join() === questions.map((q) => q.id).join() ? kept : null;
  });
  const [answers, setAnswers] = useState<Record<string, Answer>>(draft?.answers ?? {});
  const [flags, setFlags] = useState<Record<string, boolean>>(draft?.flags ?? {});
  const [part, setPart] = useState(0);
  const [view, setView] = useState<"passage" | "questions">("questions");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [graded, setGraded] = useState<SubmitAttemptResponse | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [recording, setRecording] = useState<string | null>(null); // submitting now would lose what is being said
  const [target, setTarget] = useState<{ id: string } | null>(null); // a new object per click, so the same question scrolls again
  const sent = useRef(draft?.sent ?? { work: "", id: "" }); // the same answers sent again keep their attempt id: saved once
  const notes = useNote(noteKey(userId, "self-learn", exercise.key));

  const sections = useMemo(() => examSections(questions), [questions]);
  const ordered = useMemo(() => sections.flatMap((s) => s.questions), [sections]);
  const numberOf = useMemo(() => new Map(ordered.map((q, i) => [q.id, i + 1])), [ordered]);
  const resultOf = useMemo(() => new Map((graded?.results ?? []).map((r) => [r.question_id, r])), [graded]);
  const blank = ordered.filter((q) => !isAnswered(answers[q.id])).length;
  const markKey = (id: string) => `lc:hl:${userId}:self-learn:${id}`;

  const keepDraft = useCallback(() => {
    try {
      sessionStorage.setItem(draftKey(userId), JSON.stringify({ exercise, questions, unseenLeft, answers, flags, sent: sent.current } satisfies ExamDraft));
    } catch { /* Storage is optional. */ }
  }, [exercise, questions, unseenLeft, answers, flags, userId]);
  useEffect(() => {
    if (graded || Object.keys(answers).length === 0) forgetDraft(userId);
    else keepDraft();
  }, [answers, graded, keepDraft, userId]);

  useEffect(() => {
    if (graded) return;
    const start = Date.now(); // counting ticks would run slow in a background tab
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(id);
  }, [graded]);

  // After the part of the chosen question is on screen.
  useEffect(() => {
    const card = target && document.getElementById(target.id);
    if (!card) return;
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: "start" });
  }, [target]);

  function open(section: number, questionId = sections[section].questions[0].id) {
    if (section !== part) pauseAudio(); // the player of the part being left goes off screen
    setTarget({ id: `q-${questionId}` });
    setPart(section);
    setView("questions");
  }

  function addNote(phrase: string) {
    const next = `${notes.note}${notes.note && !notes.note.endsWith("\n") ? "\n" : ""}- ${phrase}`;
    if (next.length > MAX_NOTE) return false;
    notes.setNote(next);
    return true;
  }

  function leave() {
    if (graded || blank === ordered.length || window.confirm(S.confirmLeave)) onBack();
  }

  async function handleSubmit() {
    if (blank > 0 && !window.confirm(S.confirmBlank(blank))) return;
    setSubmitting(true);
    setError("");
    const responses = ordered.map((q) => ({
      question_id: q.id,
      answer: answers[q.id] ?? (q.question_type === "sentence_ordering" ? [] : ""),
    }));
    const work = JSON.stringify(responses);
    if (sent.current.work !== work) sent.current = { work, id: crypto.randomUUID() };
    keepDraft();
    try {
      const res = await fetch("/api/self-learn/attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attempt_id: sent.current.id, responses }),
      });
      if (res.status === 423) {
        onLocked();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || S.loadError);
        return;
      }
      setGraded(data as SubmitAttemptResponse);
      setTarget({ id: "exam-score" });
    } catch {
      setError(S.loadError);
    } finally {
      setSubmitting(false);
    }
  }

  function stateOf(q: QuestionView) {
    const result = resultOf.get(q.id);
    if (result) return { key: result.grade_status, label: gradeLabel(q.question_type, result.grade_status) };
    return isAnswered(answers[q.id]) ? { key: "answered", label: S.answered } : { key: "blank", label: S.blank };
  }

  /** One recording for the whole part (conversations, talks): one player instead of one per question. */
  const sharedAudio = ({ passage, questions: list }: (typeof sections)[number]) =>
    passage && list.every((q) => q.audio_url === list[0].audio_url) ? list[0].audio_url : null;

  return (
    <section className="study-exam">
      <div className="learn-row">
        <Button type="button" variant="outline" size="sm" className="min-h-[44px]" onClick={leave}>
          <ArrowLeft size={16} aria-hidden="true" /> {S.back}
        </Button>
        {exercise.level && <span className="learn-badge">{exercise.level}</span>}
      </div>
      <div>
        <h2>{exercise.title}</h2>
      </div>

      <div className="study-bar">
        <span className="inline-flex items-center gap-1"><Timer size={16} aria-hidden="true" /> {S.timerLabel(formatElapsed(elapsed))}</span>
        <span>{S.answeredCount(ordered.length - blank, ordered.length)}</span>
        {!graded && ordered.length > 0 && (
          <Button type="button" className="min-h-[44px]" disabled={submitting || recording !== null} onClick={() => void handleSubmit()}>
            {submitting ? S.submitting : S.submitAnswers}
          </Button>
        )}
      </div>
      {(error || restartError) && <p className="learn-msg" data-error="true" role="alert">{error || restartError}</p>}

      {graded && (
        <div id="exam-score" tabIndex={-1} className="learn-feedback study-score space-y-2" role="status">
          <strong className="text-base">{questions.every((q) => q.question_type === "open_response")
            ? S.open.banner(graded.correct_count, graded.total_count)
            : S.scoreBanner(graded.score, graded.correct_count, graded.total_count)}</strong>
          <div className="learn-actions">
            <Button type="button" variant="outline" size="sm" className="min-h-[44px]" disabled={restarting} onClick={() => onRestart(graded.attempt_id)}>
              <RotateCcw size={15} aria-hidden="true" /> {S.retryExam}
            </Button>
            <Button type="button" size="sm" className="min-h-[44px]" disabled={restarting} onClick={() => onRestart()}>
              <Shuffle size={15} aria-hidden="true" /> {S.newExam}
            </Button>
          </div>
          {unseenLeft === 0 && <p>{S.poolSeen}</p>}
        </div>
      )}

      <nav className="study-palette" aria-label={S.palette}>
        {sections.map((section, i) => section.questions.map((q) => {
          const state = stateOf(q);
          const flagged = Boolean(flags[q.id]) && !graded;
          return (
            <button
              key={q.id}
              type="button"
              data-state={state.key}
              aria-current={i === part ? "true" : undefined}
              aria-label={S.paletteItem(numberOf.get(q.id)!, state.label, flagged)}
              onClick={() => open(i, q.id)}
            >
              {numberOf.get(q.id)}
              {flagged && <Flag size={12} aria-hidden="true" />}
            </button>
          );
        }))}
      </nav>

      {/* Every part stays mounted, so typed answers, replies and marks survive moving between parts. */}
      {sections.map((section, i) => (
        <div key={section.questions[0].id} hidden={i !== part}>
          {sharedAudio(section) && (
            <div className="study-listen">
              <p className="font-medium">{section.passage}</p>
              <ListenPlayer src={sharedAudio(section)!} />
            </div>
          )}
          {section.passage && !sharedAudio(section) && (
            <div className="study-switch" role="group" aria-label={S.viewLabel}>
              {(["passage", "questions"] as const).map((v) => (
                <Button key={v} type="button" size="sm" className="min-h-[44px]" variant={view === v ? "default" : "outline"} aria-pressed={view === v} onClick={() => setView(v)}>
                  {S.views[v]}
                </Button>
              ))}
            </div>
          )}
          <div className="study-panes" data-split={Boolean(section.passage) && !sharedAudio(section)} data-view={view}>
            {section.passage && !sharedAudio(section) && (
              <div className="study-passage">
                <StudyText
                  passage
                  text={section.passage}
                  lang={section.questions[0].language}
                  label={S.views.passage}
                  storageKey={markKey(`passage:${section.questions[0].id}`)}
                  onNote={addNote}
                  translate={{ questionId: section.questions[0].id, onLocked }}
                />
              </div>
            )}
            <div className="study-questions">
              {section.questions.map((q) => (
                <QuestionCard
                  key={q.id}
                  question={q}
                  number={numberOf.get(q.id)!}
                  answer={answers[q.id]}
                  flagged={Boolean(flags[q.id])}
                  result={resultOf.get(q.id)}
                  attemptId={graded?.attempt_id}
                  locked={submitting || Boolean(graded)}
                  storageKey={markKey(q.id)}
                  sharedAudio={Boolean(sharedAudio(section))}
                  onAnswer={(answer) => setAnswers((prev) => ({ ...prev, [q.id]: answer }))}
                  onRecording={(on) => setRecording((prev) => (on ? q.id : prev === q.id ? null : prev))}
                  onFlag={() => setFlags((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                  onNote={addNote}
                  onLocked={onLocked}
                  onInspectKnowledge={onInspectKnowledge}
                />
              ))}
            </div>
          </div>
        </div>
      ))}

      {sections.length > 1 && (
        <div className="learn-row">
          <Button type="button" variant="outline" size="sm" className="min-h-[44px]" disabled={part === 0} onClick={() => open(part - 1)}>{S.prevPart}</Button>
          <span className="learn-subtle">{vi.reading.part(part + 1, sections.length)}</span>
          <Button type="button" variant="outline" size="sm" className="min-h-[44px]" disabled={part === sections.length - 1} onClick={() => open(part + 1)}>{S.nextPart}</Button>
        </div>
      )}
      <Notes {...notes} />
    </section>
  );
}
