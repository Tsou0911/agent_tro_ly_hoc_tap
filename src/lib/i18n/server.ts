import { AsyncLocalStorage } from "node:async_hooks";
import { cache } from "react";
import { cookies } from "next/headers";
import { registerDicts } from "./index";
import { DICTS } from "./dicts";
import { DEFAULT_LOCALE, LOCALE_COOKIE, parseLocale, type Locale } from "./locales";
import { registerServerLocaleGetter } from "./store";

const als = new AsyncLocalStorage<Locale>();
/** One cell per React server render: nested server components run after withRequestLocale has returned, outside als.
 *  Vitest cannot cover it (cache() does not memoise there): after a build, the Brand label on `/` must follow lc_locale. */
const cell = cache((): { locale?: Locale } => ({}));
registerServerLocaleGetter(() => als.getStore() ?? cell().locale);
registerDicts(DICTS);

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
  cell().locale = locale;
  return als.run(locale, fn);
}
