"use client";
import Image from "next/image";
import { useState } from "react";
import { AudioLines, BookOpen, RotateCw, Volume2 } from "lucide-react";
import { vi } from "@/lib/i18n/vi";

export function PhraseCard() {
  const [flipped, setFlipped] = useState(false);
  const [status, setStatus] = useState("");
  function listen() {
    if (!("speechSynthesis" in window)) {
      setStatus(vi.phraseCard.unsupportedSpeech);
      return;
    }
    window.speechSynthesis.cancel();
    const phrase = new SpeechSynthesisUtterance(vi.phraseCard.greeting);
    phrase.lang = "fr-FR";
    phrase.rate = 0.85;
    phrase.onstart = () => setStatus(vi.phraseCard.speaking);
    phrase.onend = () => setStatus("");
    phrase.onerror = () => setStatus(vi.phraseCard.voiceUnavailable);
    window.speechSynthesis.speak(phrase);
  }
  return <div className="lesson-board">
    <div className="board-top"><AudioLines size={16}/> {vi.phraseCard.section}</div>
    <div className="card-stack">
      <div className="paper-back" aria-hidden="true"/>
      <article className="phrase-card">
        <div className="phrase-meta"><BookOpen size={14}/> {vi.phraseCard.label} <span>FR / VI</span></div>
        <div className="cafe-image"><Image src="/cafe-paris.webp" alt={vi.phraseCard.imageAlt} fill sizes="(max-width: 600px) 76vw, 330px" priority/></div>
        <div className="phrase-word"><div><span>{flipped ? vi.phraseCard.vietnamese : vi.phraseCard.french}</span><strong>{flipped ? vi.phraseCard.translation : vi.phraseCard.greeting}</strong></div>
          <button type="button" onClick={listen} aria-label={vi.phraseCard.listen}><Volume2 size={20}/></button>
        </div>
      </article>
    </div>
    <button className="flip-card" type="button" onClick={() => setFlipped(!flipped)}><RotateCw size={15}/> {flipped ? vi.phraseCard.flipToFrench : vi.phraseCard.flipForMeaning}</button>
    <span role="status" className="voice-status">{status}</span>
  </div>;
}
