import { getActiveLocale } from "./store";
import type { Locale } from "./locales";
import { viDict, type Dict } from "./vi-dict";
import { enDict } from "./en";
import { zhDict } from "./zh";
import { jaDict } from "./ja";
import { koDict } from "./ko";
import { deDict } from "./de";

export type { Dict };
export { LOCALES, LOCALE_META, LOCALE_COOKIE, DEFAULT_LOCALE, parseLocale, matchesLocaleScript, type Locale } from "./locales";
export { getActiveLocale, setClientLocale } from "./store";

export const DICTS: Record<Locale, Dict> = {
  vi: viDict,
  en: enDict,
  zh: zhDict,
  ja: jaDict,
  ko: koDict,
  de: deDict,
};

export function getDict(locale?: Locale): Dict {
  return DICTS[locale ?? getActiveLocale()] ?? viDict;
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
 * Recursive locale-aware proxy backed by DICTS[getActiveLocale()].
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
