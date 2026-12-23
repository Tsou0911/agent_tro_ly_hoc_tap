import { DEFAULT_LOCALE, LOCALE_COOKIE, parseLocale, type Locale } from "./locales";

type ServerGetter = () => Locale | undefined;
let serverGetter: ServerGetter | null = null;

/** Registered by server.ts (AsyncLocalStorage) for server code and by client.tsx (React context) for the HTML render of client components. */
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

/** Saves the choice in the cookie; the open page keeps its language until it reloads. */
export function setClientLocale(locale: Locale) {
  if (typeof document !== "undefined") {
    document.cookie = `${LOCALE_COOKIE}=${encodeURIComponent(locale)}; path=/; max-age=31536000; SameSite=Lax`;
  }
}
