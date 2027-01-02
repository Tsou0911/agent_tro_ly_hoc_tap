import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createRecognizer,
  isRecognitionSupported,
  type SpeechRecognitionErrorEventLike,
  type SpeechRecognitionLike,
  type SpeechRecognitionResultEventLike,
} from "./recognize";
import { cancelSpeech, isSynthesisSupported, pickVoice, speak } from "./speak";

const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, "window");

function restoreWindow() {
  if (originalWindowDescriptor) {
    Object.defineProperty(globalThis, "window", originalWindowDescriptor);
  } else {
    delete (globalThis as { window?: unknown }).window;
  }
}

function stubWindow(value: Record<string, unknown>) {
  Object.defineProperty(globalThis, "window", {
    value,
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  restoreWindow();
  vi.restoreAllMocks();
});

describe("speech recognition helpers", () => {
  it("returns false and null when window or SpeechRecognition is unavailable", () => {
    expect(isRecognitionSupported()).toBe(false);
    expect(createRecognizer({ lang: "en-US", onResult: () => {} })).toBeNull();

    stubWindow({});
    expect(isRecognitionSupported()).toBe(false);
    expect(createRecognizer({ lang: "en-US", onResult: () => {} })).toBeNull();
  });

  it("wires SpeechRecognition events and start/stop controls when supported", () => {
    let instance: SpeechRecognitionLike | null = null;
    const start = vi.fn();
    const stop = vi.fn();

    class MockSpeechRecognition implements SpeechRecognitionLike {
      lang = "";
      interimResults = true;
      continuous = true;
      onresult: ((event: SpeechRecognitionResultEventLike) => void) | null = null;
      onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null = null;
      onend: (() => void) | null = null;
      start = start;
      stop = stop;
    }

    function FakeSpeechRecognition() {
      const created = new MockSpeechRecognition();
      instance = created;
      return created;
    }

    stubWindow({ webkitSpeechRecognition: FakeSpeechRecognition });

    expect(isRecognitionSupported()).toBe(true);

    const onResult = vi.fn();
    const onError = vi.fn();
    const onEnd = vi.fn();

    const handle = createRecognizer({
      lang: "ja-JP",
      onResult,
      onError,
      onEnd,
    });

    expect(handle).not.toBeNull();
    expect(instance).not.toBeNull();
    expect(instance!.lang).toBe("ja-JP");
    expect(instance!.interimResults).toBe(false);
    expect(instance!.continuous).toBe(false);

    handle!.start();
    expect(start).toHaveBeenCalledTimes(1);

    instance!.onresult?.({
      results: [[{ transcript: "こんにちは" }], [{ transcript: "世界" }]],
    });
    expect(onResult).toHaveBeenCalledWith("こんにちは 世界");

    instance!.onerror?.({ error: "not-allowed" });
    expect(onError).toHaveBeenCalledWith("not-allowed");

    handle!.stop();
    expect(stop).toHaveBeenCalledTimes(1);

    instance!.onend?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});

describe("speech synthesis helpers", () => {
  it("returns false and null when speechSynthesis is unavailable", async () => {
    expect(isSynthesisSupported()).toBe(false);
    expect(pickVoice("en-US")).toBeNull();
    expect(() => cancelSpeech()).not.toThrow();
    await expect(speak("hello", { lang: "en-US", rate: 0.92 })).resolves.toBe(false);

    stubWindow({});
    expect(isSynthesisSupported()).toBe(false);
    expect(pickVoice("en-US")).toBeNull();
    await expect(speak("hello", { lang: "en-US", rate: 0.92 })).resolves.toBe(false);
  });

  it("matches exact language first and falls back to base language", () => {
    const voices = [
      { lang: "fr-FR", name: "French" },
      { lang: "en-GB", name: "English UK" },
      { lang: "en-US", name: "English US" },
    ] as unknown as SpeechSynthesisVoice[];

    stubWindow({
      speechSynthesis: {
        getVoices: () => voices,
        cancel: vi.fn(),
        speak: vi.fn(),
      },
    });

    expect(isSynthesisSupported()).toBe(true);
    expect(pickVoice("en_us")?.name).toBe("English US");
    expect(pickVoice("en-AU")?.name).toBe("English UK");
    expect(pickVoice("fr")?.name).toBe("French");
    expect(pickVoice("ja-JP")).toBeNull();
  });

  it("speaks with matched voice and handles completion, cancellation, and errors", async () => {
    const cancel = vi.fn();
    let spokenUtterance: {
      lang: string;
      rate: number;
      voice: SpeechSynthesisVoice | null;
      text: string;
      onend: (() => void) | null;
      onerror: ((event: { error?: string }) => void) | null;
    } | null = null;

    const usVoice = { lang: "en-US", name: "English US" } as SpeechSynthesisVoice;

    class MockUtterance {
      lang = "";
      rate = 1;
      voice: SpeechSynthesisVoice | null = null;
      onend: (() => void) | null = null;
      onerror: ((event: { error?: string }) => void) | null = null;
      text: string;

      constructor(text: string) {
        this.text = text;
      }
    }

    stubWindow({
      SpeechSynthesisUtterance: MockUtterance,
      speechSynthesis: {
        getVoices: () => [usVoice],
        cancel,
        speak: (utterance: typeof spokenUtterance) => {
          spokenUtterance = utterance;
        },
      },
    });

    const p1 = speak("Hello", { lang: "en-US", rate: 0.92 });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(spokenUtterance).not.toBeNull();
    expect(spokenUtterance!.lang).toBe("en-US");
    expect(spokenUtterance!.rate).toBe(0.92);
    expect(spokenUtterance!.voice).toBe(usVoice);
    spokenUtterance!.onend?.();
    await expect(p1).resolves.toBe(true);

    const long = speak("Costs 3.5 euros. Is it far? Yes", { lang: "en-US" });
    expect(spokenUtterance!.text.trim()).toBe("Yes"); // the last sentence ends the whole text
    spokenUtterance!.onend?.();
    await expect(long).resolves.toBe(true);

    const quoted = speak("他说：“你好。”", { lang: "zh-CN" });
    expect(spokenUtterance!.text).toBe("他说：“你好。"); // the closing quote alone is nothing to say
    spokenUtterance!.onend?.();
    await expect(quoted).resolves.toBe(true);

    const p2 = speak("Cancelled", { lang: "en-US" });
    spokenUtterance!.onerror?.({ error: "canceled" });
    await expect(p2).resolves.toBe(false);

    const p3 = speak("Broken", { lang: "en-US" });
    spokenUtterance!.onerror?.({ error: "synthesis-failed" });
    await expect(p3).rejects.toThrow("synthesis-failed");

    cancelSpeech();
    expect(cancel).toHaveBeenCalledTimes(7); // before each of the 5 texts, after the error, and by hand
  });
});
