"use client";

import { createContext, use, useContext, useState, type ReactNode } from "react";
import { Globe } from "lucide-react";
import { LOCALES, LOCALE_META, parseLocale, type Locale } from "./locales";
import { loadDict } from "./index";
import { registerServerLocaleGetter, setClientLocale } from "./store";

const LocaleContext = createContext<Locale>("vi");

/** Next bundles this file apart from server.ts, so its AsyncLocalStorage is not visible while client components render to HTML. */
function useServerRenderLocale(): Locale | undefined {
  try {
    return useContext(LocaleContext);
  } catch {
    return undefined; // Read at module level, outside a render.
  }
}
if (typeof window === "undefined") registerServerLocaleGetter(useServerRenderLocale);

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  // Suspends until this locale's dictionary is in memory; during hydration the server HTML stays on screen.
  const loading = loadDict(locale);
  if (loading) use(loading);
  // Only now: text already on screen keeps its own language while another one loads.
  if (typeof window !== "undefined") {
    (window as unknown as { __LC_LOCALE__?: Locale }).__LC_LOCALE__ = locale;
  }
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** Compact language selector for all 6 UI locales (vi, en, zh, ja, ko, de). */
export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const current = useLocale();
  const [value, setValue] = useState<Locale>(current);

  function onChange(nextRaw: string) {
    const next = parseLocale(nextRaw);
    setValue(next);
    setClientLocale(next);
    window.location.reload();
  }

  return (
    <label className="lang-switcher" aria-label="Language">
      <Globe size={15} aria-hidden="true" />
      <select
        value={value}
        aria-label="Language"
        className={compact ? "lang-select lang-select-compact" : "lang-select"}
        onChange={(e) => onChange(e.target.value)}
      >
        {LOCALES.map((code) => (
          <option key={code} value={code}>
            {LOCALE_META[code].label}
          </option>
        ))}
      </select>
    </label>
  );
}
