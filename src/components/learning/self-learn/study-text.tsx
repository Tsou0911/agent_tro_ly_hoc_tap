"use client";
import { useEffect, useRef, useState } from "react";
import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MAX_TRANSLATE_CHARS } from "@/lib/exercise/translate";
import { vi } from "@/lib/i18n/vi";
import {
  addHighlight, COLORS, findUnmarked, parseHighlights, rangeWithin, removeHighlight, segments, serializeHighlights,
  type Color, type Highlight,
} from "@/lib/progress/highlights";

type Range = { start: number; end: number };
type Translation = { phrase: string; pending?: boolean; error?: string; meaning?: string | null; source?: "vocab" | "saved" | "ai" | "no_ai" };

/** S2-07: a text of the exercise that can be marked and copied to the notes. Marks stay in this browser. */
export function StudyText({ text, lang, label, storageKey, passage = false, onNote, translate }: {
  text: string;
  lang: string;
  label: string;
  storageKey: string;
  /** Reading passage: own box, plus a typed way to mark words for the keyboard. */
  passage?: boolean;
  /** Returns false when the note is full. */
  onNote: (phrase: string) => boolean;
  /** S2-08; absent in a mock test that is not submitted yet. */
  translate?: { questionId: string; onLocked: () => void };
}) {
  const t = vi.reading;
  const S = vi.selfLearn;
  const box = useRef<HTMLDivElement>(null);
  const [marks, setMarks] = useState<Highlight[]>([]);
  const [selected, setSelected] = useState<Range | null>(null);
  const [word, setWord] = useState("");
  const [status, setStatus] = useState("");
  const [notSaved, setNotSaved] = useState(false);
  const [translation, setTranslation] = useState<Translation | null>(null);
  const asked = useRef(0);
  const phrase = ({ start, end }: Range) => text.slice(start, end).replace(/\s+/gu, " ").trim();

  useEffect(() => {
    let raw: string | null = null;
    try { raw = localStorage.getItem(storageKey); } catch { /* storage blocked: marks live until the page closes */ }
    setMarks(parseHighlights(raw, text.length));
  }, [storageKey, text]);

  useEffect(() => {
    const onSelect = () => {
      const selection = document.getSelection();
      setSelected(box.current && selection?.rangeCount ? rangeWithin(box.current, selection.getRangeAt(0), text) : null);
    };
    document.addEventListener("selectionchange", onSelect);
    return () => document.removeEventListener("selectionchange", onSelect);
  }, [text]);

  function save(next: Highlight[]) {
    setMarks(next);
    try {
      localStorage.setItem(storageKey, serializeHighlights(next, text.length));
      setNotSaved(false);
    } catch {
      setNotSaved(true);
    }
  }

  function mark(range: Range, color: Color) {
    const next = addHighlight(marks, { ...range, color });
    if (next === marks) return setStatus(t.full);
    save(next);
    setStatus(t.marked(phrase(range), t.colors[color]));
  }

  async function askMeaning(phrase: string) {
    if (!translate) return;
    const turn = ++asked.current; // only the last request may show its answer
    if (phrase.length > MAX_TRANSLATE_CHARS) return setTranslation({ phrase: "", error: S.translateTooLong(MAX_TRANSLATE_CHARS) });
    setTranslation({ phrase, pending: true });
    let next: Translation;
    try {
      const res = await fetch("/api/self-learn/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question_id: translate.questionId, text: phrase }),
      });
      if (res.status === 423) return translate.onLocked();
      const data = await res.json();
      next = res.ok ? { phrase, meaning: data.meaning, source: data.source } : { phrase, error: data?.error || S.translateFailed };
    } catch {
      next = { phrase, error: S.translateFailed };
    }
    if (turn === asked.current) setTranslation(next);
  }

  function done() {
    setSelected(null);
    document.getSelection()?.removeAllRanges();
  }

  const touched = selected ? marks.filter((h) => h.start < selected.end && h.end > selected.start) : [];

  return (
    <div className="study-text" data-passage={passage}>
      <div ref={box} className="reading-text" lang={lang} role="region" aria-label={label} tabIndex={passage ? 0 : undefined}>
        {segments(text, marks).map((piece) =>
          piece.color ? <mark key={piece.start} data-color={piece.color}>{piece.text}</mark> : <span key={piece.start}>{piece.text}</span>,
        )}
      </div>
      {selected && (
        <div className="reading-tools" role="toolbar" aria-label={t.tools} onMouseDown={(e) => e.preventDefault()}>
          {COLORS.map((color) => (
            <Button key={color} type="button" size="sm" variant="outline" aria-label={t.markWith(t.colors[color])} onClick={() => { mark(selected, color); done(); }}>
              <span className="reading-swatch" data-color={color}>{t.colors[color]}</span>
            </Button>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => { setStatus(onNote(phrase(selected)) ? t.noted(phrase(selected)) : vi.notes.full); done(); }}>
            {t.toNote}
          </Button>
          {translate && (
            <Button type="button" size="sm" onClick={() => { void askMeaning(phrase(selected)); done(); }}>
              <Languages size={14} aria-hidden="true" /> {S.translate}
            </Button>
          )}
          {touched.length > 0 && (
            <Button type="button" size="sm" variant="outline" onClick={() => { save(touched.reduce((rest, h) => removeHighlight(rest, h.start), marks)); setStatus(t.unmarked); done(); }}>
              {t.unmark}
            </Button>
          )}
        </div>
      )}
      {passage && (
        <form
          className="study-word learn-form"
          onSubmit={(e) => {
            e.preventDefault();
            const found = findUnmarked(text, marks, word);
            if (found) mark(found, COLORS[0]);
            else setStatus(t.notFound(word.trim()));
          }}
        >
          <label>{t.word}<input value={word} maxLength={100} onChange={(e) => setWord(e.target.value)} /></label>
          <div className="learn-actions">
            <Button type="submit" size="sm" variant="outline" disabled={!word.trim()}>{t.mark}</Button>
            {translate && (
              <Button type="button" size="sm" variant="outline" disabled={!word.trim()} onClick={() => {
                // The passage's own spelling: the server compares letter case.
                const found = findUnmarked(text, [], word);
                if (found) void askMeaning(phrase(found));
                else setStatus(S.translateOutside);
              }}>
                <Languages size={14} aria-hidden="true" /> {S.translate}
              </Button>
            )}
            {marks.length > 0 && <Button type="button" size="sm" variant="outline" onClick={() => { save([]); setStatus(t.unmarked); }}>{S.clearMarks}</Button>}
          </div>
        </form>
      )}
      {!passage && translate && text.length <= MAX_TRANSLATE_CHARS && (
        <Button type="button" size="sm" variant="ghost" onClick={() => void askMeaning(phrase({ start: 0, end: text.length }))}>
          <Languages size={14} aria-hidden="true" /> {S.translateAll}
        </Button>
      )}
      <div role="status" className="study-status">
        {translation && !translation.error && !selected && (
          <div className="learn-feedback study-meaning">
            {translation.phrase && <strong>{translation.phrase}</strong>}
            <p>{translation.pending ? S.translating : translation.meaning ?? S.translateNoAi}</p>
            {translation.source && translation.source !== "no_ai" && <span className="learn-badge">{S.translateSources[translation.source]}</span>}
            <Button type="button" size="sm" variant="outline" onClick={() => { asked.current += 1; setTranslation(null); }}>{S.translateClose}</Button>
          </div>
        )}
        {status && <p className="learn-subtle">{status}</p>}
      </div>
      {translation?.error && <p className="learn-msg" data-error="true" role="alert">{translation.error}</p>}
      {notSaved && <p className="learn-msg" data-error="true" role="alert">{t.notSaved}</p>}
    </div>
  );
}
