export const LOCALES = ["vi", "en", "zh", "ja", "ko", "de"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "vi";
export const LOCALE_COOKIE = "lc_locale";

export const LOCALE_META: Record<
  Locale,
  { label: string; htmlLang: string; promptName: string; langCode: string }
> = {
  vi: { label: "Tiếng Việt", htmlLang: "vi", promptName: "Vietnamese (Tiếng Việt)", langCode: "vi-VN" },
  en: { label: "English", htmlLang: "en", promptName: "English", langCode: "en-US" },
  zh: { label: "中文", htmlLang: "zh-CN", promptName: "Chinese (中文)", langCode: "zh-CN" },
  ja: { label: "日本語", htmlLang: "ja", promptName: "Japanese (日本語)", langCode: "ja-JP" },
  ko: { label: "한국어", htmlLang: "ko", promptName: "Korean (한국어)", langCode: "ko-KR" },
  de: { label: "Deutsch", htmlLang: "de", promptName: "German (Deutsch)", langCode: "de-DE" },
};

export function parseLocale(raw?: string | null): Locale {
  if (!raw) return DEFAULT_LOCALE;
  const clean = raw.trim().toLowerCase().split("-")[0];
  return (LOCALES as readonly string[]).includes(clean) ? (clean as Locale) : DEFAULT_LOCALE;
}

/** Checks that a translated AI feedback/review matches the expected UI locale script (prevents returning untranslated text). */
export function matchesLocaleScript(text: string, locale: Locale): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (locale === "vi") return /[ăđơư\u1EA0-\u1EF9]/iu.test(trimmed.normalize("NFC"));
  if (locale === "zh") return /\p{Script=Han}/u.test(trimmed);
  if (locale === "ja") return /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(trimmed);
  if (locale === "ko") return /\p{Script=Hangul}/u.test(trimmed);
  return /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(trimmed);
}
