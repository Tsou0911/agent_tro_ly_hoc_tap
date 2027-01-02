"use client";
import { useState } from "react";
import { vi } from "@/lib/i18n/vi";

export const pauseAudio = (except?: HTMLAudioElement) =>
  document.querySelectorAll("audio").forEach((audio) => { if (audio !== except) audio.pause(); });

/** The recording of a listening question. Starting one stops the others, so two never play at once. */
export function ListenPlayer({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <audio
        controls
        className="mt-2 w-full"
        src={src}
        aria-label={vi.practice.play}
        onPlay={(e) => { setFailed(false); pauseAudio(e.currentTarget); }}
        onError={() => setFailed(true)}
      />
      {failed && <p className="learn-msg" data-error="true" role="alert">{vi.pages.materials.noAudio}</p>}
    </>
  );
}
