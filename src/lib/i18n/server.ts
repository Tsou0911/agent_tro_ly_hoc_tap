import { AsyncLocalStorage } from "node:async_hooks";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, parseLocale, type Locale } from "./locales";
import { registerServerLocaleGetter } from "./store";

const als = new AsyncLocalStorage<Locale>();
registerServerLocaleGetter(() => als.getStore());

/** Reads the lc_locale cookie on the server; falls back to ALS or default when outside a request (e.g. build/tests). */
export async function getServerLocale(): Promise<Locale> {
  try {
    const store = await cookies();
    const raw = store.get(LOCALE_COOKIE)?.value;
    if (raw) return parseLocale(raw);
  } catch {
    // Outside a Next.js request context (vitest or static prerender).
  }
  return als.getStore() ?? DEFAULT_LOCALE;
}

export function runWithLocale<T>(locale: Locale, fn: () => T): T {
  return als.run(locale, fn);
}

export async function withRequestLocale<T>(fn: () => Promise<T>): Promise<T> {
  const locale = await getServerLocale();
  return als.run(locale, fn);
}
