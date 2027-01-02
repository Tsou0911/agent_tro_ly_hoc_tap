"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Sparkles, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Translatable } from "@/components/learning/translatable";
import { vi } from "@/lib/i18n/vi";
import { voiceEnabled } from "@/lib/speech/enabled";
import { createRecognizer, isRecognitionSupported, type RecognizerHandle } from "@/lib/speech/recognize";
import { cancelSpeech, isSynthesisSupported, speak } from "@/lib/speech/speak";
import { pauseAudio } from "./listen-player";
import type { GradedQuestionResultView, QuestionView } from "./types";

const MAX_ANSWER = 1000; // submittedAnswerSchema

/** S2-13: the text of a writing task, or what the student said aloud (microphone when allowed, typed otherwise). */
export function OpenAnswer({ question: q, value, locked, onAnswer, onRecording }: { question: QuestionView; value: string; locked: boolean; onAnswer: (answer: string) => void; onRecording: (on: boolean) => void }) {
  const S = vi.selfLearn.open;
  const spoken = Boolean(q.audio_url);
  const [mic, setMic] = useState(false); // after mount: the server cannot know the browser
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const recognizer = useRef<RecognizerHandle | null>(null);
  const latest = useRef(value);
  useEffect(() => { latest.current = value; }, [value]);
  useEffect(() => {
    setMic(voiceEnabled() && isRecognitionSupported());
    return () => recognizer.current?.stop();
  }, []);

  function toggleMic() {
    if (recording) { recognizer.current?.stop(); return; }
    pauseAudio();
    cancelSpeech();
    setError("");
    recognizer.current = createRecognizer({
      lang: q.language,
      onResult: (text) => onAnswer(`${latest.current} ${text}`.trim().slice(0, MAX_ANSWER)),
      onError: (code) => setError(code === "not-allowed" ? vi.practice.micDenied : vi.practice.noSpeech),
      onEnd: () => { setRecording(false); onRecording(false); },
    });
    recognizer.current?.start();
    setRecording(Boolean(recognizer.current));
    onRecording(Boolean(recognizer.current));
  }

  return (
    <div className="mt-3 space-y-2">
      {q.options.length > 0 && <p className="learn-subtle">{S.hints}: <span lang={q.language}>{q.options.join(" · ")}</span></p>}
      {spoken && <p className="learn-subtle">{mic ? S.speakMic : S.speakTyped}</p>}
      {spoken && mic && !locked && (
        <Button type="button" variant="outline" size="sm" className="min-h-[44px]" aria-pressed={recording} onClick={toggleMic}>
          <Mic size={15} aria-hidden="true" /> {recording ? vi.practice.stopRecording : vi.practice.useMic}
        </Button>
      )}
      <textarea
        value={value}
        onChange={(e) => onAnswer(e.target.value)}
        disabled={locked || recording}
        maxLength={MAX_ANSWER}
        rows={spoken ? 3 : 8}
        lang={q.language}
        aria-label={`${q.prompt_vi} ${q.prompt_target}`.trim()}
        placeholder={spoken ? vi.selfLearn.typePlaceholder : S.placeholder}
        className="w-full rounded-md border border-[color:var(--line-field)] bg-background px-3 py-2 text-sm"
      />
      {error && <p className="learn-msg" data-error="true" role="alert">{error}</p>}
    </div>
  );
}

/** After submitting: the model answer, the checklist and, on request, AI comments on the saved answer. */
export function OpenReview({ question: q, result, attemptId, onLocked }: { question: QuestionView; result: GradedQuestionResultView; attemptId: string; onLocked: () => void }) {
  const S = vi.selfLearn.open;
  const model = result.accepted_answers[0] ?? "";
  const [canSpeak, setCanSpeak] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reply, setReply] = useState<{ feedback: string; feedback_vi: string | null } | null>(null);
  useEffect(() => { setCanSpeak(isSynthesisSupported()); return cancelSpeech; }, []);

  async function ask() {
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/self-learn/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attempt_id: attemptId, question_id: q.id }),
      });
      if (res.status === 423) { onLocked(); return; }
      const data = await res.json();
      if (res.ok) setReply(data);
      else setError(data?.error || vi.selfLearn.loadError);
    } catch {
      setError(vi.selfLearn.loadError);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">{S.model}</p>
      <p className="learn-quote whitespace-pre-line" lang={q.language}>{model}</p>
      {q.audio_url && canSpeak && (
        <Button type="button" variant="outline" size="sm" className="min-h-[44px]" onClick={() => { pauseAudio(); cancelSpeech(); setError(""); speak(model, { lang: q.language, rate: 0.92 }).catch(() => setError(vi.practice.playFailed)); }}>
          <Volume2 size={15} aria-hidden="true" /> {S.listen}
        </Button>
      )}
      <p className="learn-feedback"><strong>{S.checklist}:</strong> {result.static_explanation_vi}</p>
      {reply ? (
        <div role="status">
          <p className="text-sm font-semibold">{vi.practice.feedbackHeading}</p>
          <Translatable className="learn-feedback" text={reply.feedback} translation={reply.feedback_vi} lang={reply.feedback_vi ? q.language : undefined} />
        </div>
      ) : result.grade_status !== "incorrect" && (
        <div className="space-y-1">
          <Button type="button" variant="secondary" size="sm" className="min-h-[44px]" disabled={pending} onClick={() => void ask()}>
            <Sparkles size={15} aria-hidden="true" /> {pending ? S.asking : S.ask}
          </Button>
          <p className="learn-subtle">{S.askNote}</p>
        </div>
      )}
      {error && <p className="learn-msg" data-error="true" role="alert">{error}</p>}
    </div>
  );
}
