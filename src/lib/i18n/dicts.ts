import type { Locale } from "./locales";
import { viDict, type Dict } from "./vi-dict";
import { enDict } from "./en";
import { zhDict } from "./zh";
import { jaDict } from "./ja";
import { koDict } from "./ko";
import { deDict } from "./de";

/** All six dictionaries. Server and tests only: importing this from client code ships every language to the browser. */
export const DICTS: Record<Locale, Dict> = {
  vi: viDict,
  en: enDict,
  zh: zhDict,
  ja: jaDict,
  ko: koDict,
  de: deDict,
};
