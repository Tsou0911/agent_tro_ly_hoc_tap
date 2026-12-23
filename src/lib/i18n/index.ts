import { getActiveLocale } from "./store";
import type { Locale } from "./locales";
import { viDict, type Dict } from "./vi-dict";

export type { Dict };
export { LOCALES, LOCALE_META, LOCALE_COOKIE, DEFAULT_LOCALE, parseLocale, matchesLocaleScript, type Locale } from "./locales";
export { getActiveLocale, setClientLocale } from "./store";

/** Dictionaries in memory: Vietnamese is always bundled; server.ts adds the rest, the browser loads only its own. */
const loaded: Partial<Record<Locale, Dict>> = { vi: viDict };

const LOADERS: Record<Exclude<Locale, "vi">, () => Promise<Dict>> = {
  en: () => import("./en").then((m) => m.enDict),
  zh: () => import("./zh").then((m) => m.zhDict),
  ja: () => import("./ja").then((m) => m.jaDict),
  ko: () => import("./ko").then((m) => m.koDict),
  de: () => import("./de").then((m) => m.deDict),
};
const pending = new Map<Locale, Promise<void>>();
const RETRY_AFTER_MS = 30_000;

export function registerDicts(dicts: Partial<Record<Locale, Dict>>) {
  Object.assign(loaded, dicts);
}

/** Undefined when the dictionary is ready, else one stable promise. It never rejects: when the download fails twice the UI stays Vietnamese. */
export function loadDict(locale: Locale): Promise<void> | undefined {
  if (locale === "vi" || loaded[locale]) return undefined;
  let promise = pending.get(locale);
  if (!promise) {
    promise = LOADERS[locale]().catch(LOADERS[locale]).then(
      (dict) => registerDicts({ [locale]: dict }),
      (error) => {
        console.error("Dictionary failed to load:", locale, error);
        // Not at once: React renders again when this settles, and a new promise there would suspend it in a loop.
        setTimeout(() => pending.delete(locale), RETRY_AFTER_MS);
      },
    );
    pending.set(locale, promise);
  }
  return promise;
}

export function getDict(locale?: Locale): Dict {
  return loaded[locale ?? getActiveLocale()] ?? viDict;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function resolvePath(root: unknown, path: readonly string[]): unknown {
  let cur: unknown = root;
  for (const seg of path) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return cur;
}

/**
 * Recursive locale-aware proxy backed by getDict().
 * Allows existing `const t = vi.section` module-level aliases to resolve dynamically per active locale.
 */
export function createLocaleProxy(path: readonly string[] = []): Dict {
  const baseTarget = resolvePath(viDict, path);
  const proxyTarget = (isPlainObject(baseTarget) ? baseTarget : {}) as Record<string, unknown>;
  const childCache = new Map<string, unknown>();

  return new Proxy(proxyTarget, {
    get(_target, prop) {
      if (typeof prop === "symbol") {
        const active = resolvePath(getDict(), path) as Record<symbol, unknown> | undefined;
        return active ? active[prop] : undefined;
      }
      const baseVal = proxyTarget[prop];
      if (isPlainObject(baseVal)) {
        let child = childCache.get(prop);
        if (!child) {
          child = createLocaleProxy([...path, prop]);
          childCache.set(prop, child);
        }
        return child;
      }
      const activeObj = resolvePath(getDict(), path) as Record<string, unknown> | undefined;
      return activeObj && prop in activeObj ? activeObj[prop] : baseVal;
    },
    ownKeys() {
      const activeObj = resolvePath(getDict(), path);
      return Reflect.ownKeys(isPlainObject(activeObj) ? activeObj : proxyTarget);
    },
    getOwnPropertyDescriptor(_target, prop) {
      const activeObj = resolvePath(getDict(), path);
      const src = isPlainObject(activeObj) ? activeObj : proxyTarget;
      const desc = Reflect.getOwnPropertyDescriptor(src, prop);
      if (!desc) return undefined;
      return { ...desc, configurable: true };
    },
  }) as unknown as Dict;
}
