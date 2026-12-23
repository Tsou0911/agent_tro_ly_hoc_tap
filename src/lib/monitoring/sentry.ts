/**
 * Lightweight, zero-dependency, env-gated Sentry error reporter stub (OPS-02).
 *
 * - Local dev & CI work out of the box with no SENTRY_DSN configured (strict no-op).
 * - When SENTRY_DSN (server) or NEXT_PUBLIC_SENTRY_DSN (client) is set, sends a
 *   minimal Sentry Envelope with scrubbed metadata (never sends tokens, cookies,
 *   passwords, or student answers).
 * - Can be upgraded in-place to `@sentry/nextjs` later without changing callers.
 */

export interface SentryDsnParts {
  publicKey: string;
  endpoint: string;
}

export interface MonitoringContext {
  route?: string;
  code?: string;
  tags?: Record<string, string>;
}

const REDACTED_KEYS = /(token|secret|password|authorization|cookie|api[-_]?key|answer|transcript)/i;

export function parseSentryDsn(dsn: string | undefined | null): SentryDsnParts | null {
  if (!dsn) return null;
  const trimmed = dsn.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    const publicKey = url.username;
    const segments = url.pathname.split("/").filter(Boolean);
    const projectId = segments.pop();
    if (!publicKey || !projectId || (url.protocol !== "https:" && url.protocol !== "http:")) {
      return null;
    }
    const prefix = segments.length > 0 ? `/${segments.join("/")}` : "";
    return {
      publicKey,
      endpoint: `${url.protocol}//${url.host}${prefix}/api/${projectId}/envelope/`,
    };
  } catch {
    return null;
  }
}

export function getActiveSentryDsn(): string | null {
  const raw = typeof window === "undefined"
    ? process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN
    : process.env.NEXT_PUBLIC_SENTRY_DSN;
  return raw?.trim() ? raw.trim() : null;
}

export function isSentryEnabled(): boolean {
  return parseSentryDsn(getActiveSentryDsn()) !== null;
}

export function sanitizeTags(tags?: Record<string, string>): Record<string, string> {
  if (!tags) return {};
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(tags)) {
    clean[k] = REDACTED_KEYS.test(k) ? "[REDACTED]" : String(v).slice(0, 200);
  }
  return clean;
}

/**
 * Reports an unexpected exception when SENTRY_DSN is configured.
 * Always resolves safely and never throws into request handlers.
 */
export async function captureException(error: unknown, context: MonitoringContext = {}): Promise<boolean> {
  const dsn = getActiveSentryDsn();
  const parsed = parseSentryDsn(dsn);
  if (!parsed) return false;

  const err = error instanceof Error ? error : new Error(String(error));
  const eventId = crypto.randomUUID().replace(/-/g, "");
  const header = JSON.stringify({ event_id: eventId, dsn });
  const itemHeader = JSON.stringify({ type: "event" });
  const payload = JSON.stringify({
    event_id: eventId,
    timestamp: Date.now() / 1000,
    level: "error",
    platform: "javascript",
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || "development",
    tags: sanitizeTags({
      ...(context.route ? { route: context.route } : {}),
      ...(context.code ? { code: context.code } : {}),
      ...context.tags,
    }),
    exception: {
      values: [{ type: err.name || "Error", value: err.message.slice(0, 500) }],
    },
  });

  try {
    const res = await fetch(parsed.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, sentry_client=lang-companion-stub/0.1`,
      },
      body: `${header}\n${itemHeader}\n${payload}\n`,
      signal: AbortSignal.timeout(1500),
    });
    return res.ok;
  } catch {
    return false;
  }
}
