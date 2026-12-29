/**
 * Shared Edge/Node-safe helpers for offline-resilient Supabase auth checks.
 *
 * SECURITY:
 *  - Only treats explicit connectivity/network errors as offline.
 *  - Expired, malformed, or revoked JWT errors MUST return `false` so online
 *    requests always enforce normal re-authentication.
 */

export const OFFLINE_SESSION_HEADER = "x-offline-session";

const SUPABASE_AUTH_COOKIE_RE = /^sb-.+-auth-token(?:\.\d+)?$/i;

const NETWORK_ERROR_CODES = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
]);

const NETWORK_ERROR_PATTERNS = [
  "fetch failed",
  "failed to fetch",
  "load failed",
  "network",
  "enotfound",
  "eai_again",
  "econnrefused",
  "econnreset",
  "etimedout",
  "enetunreach",
  "ehostunreach",
  "socket hang up",
  "connect timeout",
];

function checkSingleErrorObject(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === "string") {
    const lower = err.toLowerCase();
    return NETWORK_ERROR_PATTERNS.some((p) => lower.includes(p));
  }
  if (typeof err !== "object") return false;

  const obj = err as {
    name?: unknown;
    message?: unknown;
    code?: unknown;
    status?: unknown;
    details?: unknown;
    hint?: unknown;
    cause?: unknown;
  };

  const name = String(obj.name ?? "").toLowerCase();
  if (name.includes("retryable") || name === "authretryablefetcherror") {
    return true;
  }

  const status = Number(obj.status ?? -1);
  if (status === 0 || status === 502 || status === 503 || status === 504) {
    return true;
  }

  const code = String(obj.code ?? "").toUpperCase();
  if (NETWORK_ERROR_CODES.has(code)) {
    return true;
  }

  const combined = `${String(obj.message ?? "")} ${String(
    obj.details ?? ""
  )}`.toLowerCase();
  if (NETWORK_ERROR_PATTERNS.some((p) => combined.includes(p))) {
    return true;
  }

  if (obj.cause && obj.cause !== err) {
    return checkSingleErrorObject(obj.cause);
  }

  return false;
}

export function isSupabaseNetworkError(err: unknown): boolean {
  return checkSingleErrorObject(err);
}

/**
 * Checks whether a Supabase SSR auth cookie (`sb-<ref>-auth-token` or chunked
 * `sb-<ref>-auth-token.0`, `.1`, ...) exists with a non-empty value.
 */
export function hasSupabaseAuthCookie(
  allCookies: ReadonlyArray<{ name: string; value?: string | null }>
): boolean {
  return allCookies.some(
    (c) =>
      SUPABASE_AUTH_COOKIE_RE.test(c.name) &&
      typeof c.value === "string" &&
      c.value.trim().length > 0
  );
}
