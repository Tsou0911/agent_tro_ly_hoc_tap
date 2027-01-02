"use client";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, RotateCcw, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { vi } from "@/lib/i18n/vi";
import { cancelSpeech, isSynthesisSupported, speak } from "@/lib/speech/speak";
import { Examples } from "./item-parts";
import type { PracticeItem } from "./types";

/** Vocabulary cards: recall the meaning, then look. A word not remembered comes back in this round until it is. */
export function Flashcards({ words, onClose, onLocked }: { words: PracticeItem[]; onClose: () => void; onLocked: () => void }) {
  const S = vi.selfLearn;
  const [queue, setQueue] = useState(words);
  const [shown, setShown] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [canSpeak, setCanSpeak] = useState(false); // the server cannot know
  useEffect(() => {
    setCanSpeak(isSynthesisSupported());
    return cancelSpeech;
  }, []);
  const word = queue[0];

  async function answer(remembered: boolean) {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/self-learn/vocab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item_id: word.id, remembered }),
      });
      if (res.status === 423) return onLocked();
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error || S.cardSaveFailed);
        return;
      }
      setQueue(([first, ...rest]) => (remembered ? rest : [...rest, first]));
      setShown(false);
    } catch {
      setError(S.cardSaveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="learn-box space-y-4">
      <div className="learn-row">
        <Button type="button" variant="outline" size="sm" className="min-h-[44px]" onClick={onClose}>
          <ArrowLeft size={16} aria-hidden="true" /> {S.back}
        </Button>
        <span className="learn-badge" role="status">{S.cardProgress(words.length - queue.length, words.length)}</span>
      </div>
      {!word ? <p className="learn-feedback" data-tone="ok">{S.cardsDone(words.length)}</p> : (
        <>
          <div className="space-y-3 py-6 text-center" aria-live="polite">
            <p className="text-3xl font-semibold" lang={word.language}>{word.title_target}</p>
            {canSpeak && (
              <Button type="button" variant="outline" size="sm" className="min-h-[44px]" onClick={() => void speak(word.title_target, { lang: word.language }).catch(() => undefined)}>
                <Volume2 size={16} aria-hidden="true" /> {S.cardSpeak}
              </Button>
            )}
            {shown ? (
              <div className="mx-auto max-w-prose space-y-3 text-left">
                <p className="text-center text-lg">{word.summary_vi}</p>
                <Examples item={word} />
              </div>
            ) : <p className="learn-subtle">{S.cardHint}</p>}
          </div>
          {error && <p className="learn-msg" data-error="true" role="alert">{error}</p>}
          <div className="flex flex-wrap justify-center gap-2">
            {shown ? (
              <>
                <Button type="button" variant="outline" className="min-h-[44px]" disabled={saving} onClick={() => void answer(false)}>
                  <RotateCcw size={16} aria-hidden="true" /> {S.cardForgot}
                </Button>
                <Button type="button" className="min-h-[44px]" disabled={saving} onClick={() => void answer(true)}>
                  <Check size={16} aria-hidden="true" /> {S.cardKnown}
                </Button>
              </>
            ) : <Button type="button" className="min-h-[44px]" onClick={() => setShown(true)}>{S.cardShow}</Button>}
          </div>
        </>
      )}
    </section>
  );
}
