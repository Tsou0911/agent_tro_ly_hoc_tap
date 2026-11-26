export interface SpeakOptions {
  lang?: string;
  rate?: number;
}

interface SpeechUtteranceLike {
  lang: string;
  rate: number;
  voice: SpeechSynthesisVoice | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
}

type SpeechUtteranceConstructor = new (text: string) => SpeechUtteranceLike;

type SpeechSynthesisWindow = Window & {
  SpeechSynthesisUtterance?: SpeechUtteranceConstructor;
};

function getUtteranceConstructor(): SpeechUtteranceConstructor | null {
  if (typeof window === "undefined") return null;
  const speechWindow = window as SpeechSynthesisWindow;
  if (speechWindow.SpeechSynthesisUtterance) {
    return speechWindow.SpeechSynthesisUtterance;
  }
  if (typeof SpeechSynthesisUtterance !== "undefined") {
    return SpeechSynthesisUtterance as unknown as SpeechUtteranceConstructor;
  }
  return null;
}

export function isSynthesisSupported(): boolean {
  if (typeof window === "undefined") return false;
  return "speechSynthesis" in window && Boolean(window.speechSynthesis);
}

export function pickVoice(lang: string): SpeechSynthesisVoice | null {
  if (!isSynthesisSupported()) return null;
  const synthesis = window.speechSynthesis;
  if (typeof synthesis.getVoices !== "function") return null;

  const voices = synthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  const normalized = lang.trim().toLowerCase().replace(/_/g, "-");
  if (!normalized) return null;

  const exactMatch = voices.find(
    (voice) => voice.lang.trim().toLowerCase().replace(/_/g, "-") === normalized,
  );
  if (exactMatch) return exactMatch;

  const baseLang = normalized.split("-")[0];
  const baseMatch = voices.find(
    (voice) => voice.lang.trim().toLowerCase().replace(/_/g, "-").split("-")[0] === baseLang,
  );
  return baseMatch ?? null;
}

export function cancelSpeech(): void {
  if (!isSynthesisSupported()) return;
  window.speechSynthesis.cancel();
}

export function speak(text: string, options: SpeakOptions = {}): Promise<boolean> {
  if (!isSynthesisSupported() || !text.trim()) {
    return Promise.resolve(false);
  }

  const Utterance = getUtteranceConstructor();
  if (!Utterance) {
    return Promise.resolve(false);
  }

  cancelSpeech();

  return new Promise<boolean>((resolve, reject) => {
    const utterance = new Utterance(text);
    if (options.lang) {
      utterance.lang = options.lang;
      const voice = pickVoice(options.lang);
      if (voice) {
        utterance.voice = voice;
      }
    }
    if (typeof options.rate === "number") {
      utterance.rate = options.rate;
    }

    utterance.onend = () => resolve(true);
    utterance.onerror = (event) => {
      const code = event?.error ?? "";
      if (code === "interrupted" || code === "canceled") {
        resolve(false);
        return;
      }
      reject(new Error(code || "speech_synthesis_error"));
    };

    window.speechSynthesis.speak(utterance as unknown as SpeechSynthesisUtterance);
  });
}
