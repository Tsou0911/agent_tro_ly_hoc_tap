import { createLocaleProxy } from "./index";
import type { viDict } from "./vi-dict";

/**
 * Locale-aware UI & server dictionary proxy.
 * Defaults to Vietnamese (`vi`) and dynamically switches across `vi`, `en`, `zh`, `ja`, `ko`, `de`
 * based on the active request/browser locale (`lc_locale` cookie).
 */
export const vi = createLocaleProxy() as typeof viDict;
