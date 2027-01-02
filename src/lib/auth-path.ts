import type { Role } from "@/types/database";

/** Where /auth/callback sends a password-reset link. */
export const RESET_PATH = "/reset-password";

export function normalizeJoinCode(value: string) {
  const code = value.trim();
  if (!/^(?:[a-z0-9]{6}|[a-z0-9]{8})$/i.test(code)) return null;
  return code.length === 8 ? code.toLowerCase() : code.toUpperCase();
}

export function joinDestination(next: unknown): string | null {
  const code = typeof next === "string" ? /^\/join\/((?:[a-z0-9]{6}|[a-z0-9]{8}))$/i.exec(next)?.[1] : undefined;
  const normalized = code ? normalizeJoinCode(code) : null;
  return normalized ? "/join/" + normalized : null;
}

export function roleDestination(role: Role, next?: unknown) {
  const invitation = role === "student" ? joinDestination(next) : null;
  if (invitation) return invitation;
  if (typeof next !== "string") return "/" + role;

  try {
    const url = new URL(next, "http://linguacompanion.local");
    if (url.origin !== "http://linguacompanion.local") return "/" + role;
    if (url.pathname !== "/" + role && !url.pathname.startsWith("/" + role + "/")) {
      return "/" + role;
    }
    return url.pathname + url.search;
  } catch {
    return "/" + role;
  }
}
