import { vi } from "./i18n/vi";

type Entry = { code: keyof typeof vi.languages; native: string; aliases: string[]; ocr: string; selfLearnEnabled: boolean };

/** Languages a class can be created in (D10), with their voice and OCR model. The database stores the Vietnamese name, so it is an alias here, whatever the UI language. Add a row here and in vi.languages to open another. */
export const LANGUAGES: readonly Entry[] = [
  { code: "en-US", native: "English", aliases: ["english", "anh"], ocr: "eng", selfLearnEnabled: true },
  { code: "zh-CN", native: "中文", aliases: ["chinese", "mandarin", "trung", "hoa", "汉语", "漢語", "普通话"], ocr: "chi_sim", selfLearnEnabled: true },
  { code: "ja-JP", native: "日本語", aliases: ["japanese", "nhật"], ocr: "jpn", selfLearnEnabled: true },
  { code: "ko-KR", native: "한국어", aliases: ["korean", "hàn"], ocr: "kor", selfLearnEnabled: true },
  { code: "de-DE", native: "Deutsch", aliases: ["german", "đức"], ocr: "deu", selfLearnEnabled: true },
];

export type SelfLearnLanguageCode = "en-US" | "zh-CN" | "ja-JP" | "ko-KR" | "de-DE";
export const SELF_LEARN_LANGUAGES = LANGUAGES.filter((l) => l.selfLearnEnabled);
export const isSelfLearnLanguage = (code: string): code is SelfLearnLanguageCode =>
  SELF_LEARN_LANGUAGES.some((l) => l.code === code);

/** Scripts written without spaces (or, for Korean, with particles glued on): match by substring, not by word. */
export const UNSPACED_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u30FC\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

/** True when text has letters only Vietnamese uses (đ, ơ, ạ, ế…): catches a "translation" left in the class language. */
export const isVietnamese = (text: string) => /[ăđơư\u1EA0-\u1EF9]/iu.test(text.normalize("NFC"));

const names = LANGUAGES.map((language) => ({
  language,
  names: [language.native, ...language.aliases].map((n) => n.normalize("NFC").toLowerCase()),
}));

/** The language a teacher's free text ("Tiếng Nhật N5", "Japanese", "日本語") names; the longest matching name wins. */
export function findLanguage(text: string): Entry | undefined {
  const words = ` ${text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")} `;
  let best: { language: Entry; length: number } | undefined;
  for (const entry of names) {
    for (const name of entry.names) {
      if (!words.includes(UNSPACED_SCRIPT.test(name) ? name : ` ${name} `) || name.length <= (best?.length ?? 0)) continue;
      best = { language: entry.language, length: name.length };
    }
  }
  return best?.language;
}

/** The class language on screen, in the UI language: "Chinese" and "Tiếng Trung" are one; a teacher's own text ("Tiếng Nhật N5") stays as written. */
export function classLanguage(text: string) {
  const own = text.trim().normalize("NFC").toLowerCase().replace(/^tiếng /, "");
  const entry = LANGUAGES.find((l) => own === l.native.toLowerCase() || l.aliases.includes(own));
  return entry ? vi.languages[entry.code] : text;
}

/** How prompts name the class language: "日本語 (japanese)". Only names from the list enter a system prompt, never the teacher's text. */
export function languageName(text: string) {
  const language = findLanguage(text);
  return language ? `${language.native} (${language.aliases[0]})` : "ngôn ngữ ghi ở trường language";
}

/** Built-in listening samples. */
export const SAMPLE_PASSAGES: Partial<Record<string, string>> = {
  "en-US": "Excuse me, does this bus stop near the library? Yes, get off after the bridge. The library is on the left, opposite the bakery.",
  "zh-CN": "请问，这趟车到图书馆吗？过桥以后下车。图书馆在左边，就在面包店的对面。",
  "ja-JP": "すみません、図書館はどこですか。橋を渡ってください。図書館は左側、パン屋の向かいにあります。",
  "de-DE": "Entschuldigung, wo ist die Bibliothek? Gehen Sie über die Brücke. Die Bibliothek ist links, gegenüber der Bäckerei.",
  "ko-KR": "실례합니다. 도서관은 어디에 있나요? 다리를 건너세요. 도서관은 빵집 맞은편 왼쪽에 있어요.",
};
