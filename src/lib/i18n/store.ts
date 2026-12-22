import { DEFAULT_LOCALE, LOCALE_COOKIE, parseLocale, type Locale } from "./locales";

type ServerGetter = () => Locale | undefined;
let serverGetter: ServerGetter | null = null;

/** Registered by src/lib/i18n/server.ts using Node AsyncLocalStorage. */
export function registerServerLocaleGetter(getter: ServerGetter) {
  serverGetter = getter;
}

function readCookieLocale(): Locale | undefined {
  if (typeof document === "undefined") return undefined;
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${LOCALE_COOKIE}=([^;]+)`));
  return match ? parseLocale(decodeURIComponent(match[1])) : undefined;
}

/** Active locale for the current request (server ALS) or browser tab (client window/cookie). */
export function getActiveLocale(): Locale {
  if (typeof window !== "undefined") {
    const win = window as unknown as { __LC_LOCALE__?: Locale };
    if (win.__LC_LOCALE__) return win.__LC_LOCALE__;
    const fromCookie = readCookieLocale();
    if (fromCookie) {
      win.__LC_LOCALE__ = fromCookie;
      return fromCookie;
    }
    return DEFAULT_LOCALE;
  }
  return serverGetter?.() ?? DEFAULT_LOCALE;
}

/** Sets the client locale cookie and in-memory tab value. */
export function setClientLocale(locale: Locale) {
  if (typeof window !== "undefined") {
    (window as unknown as { __LC_LOCALE__?: Locale }).__LC_LOCALE__ = locale;
  }
  if (typeof document !== "undefined") {
    document.cookie = `${LOCALE_COOKIE}=${encodeURIComponent(locale)}; path=/; max-age=31536000; SameSite=Lax`;
  }
}
