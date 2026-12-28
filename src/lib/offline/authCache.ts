/**
 * Minimal client-side offline session identity cache for NeoZyntra School ERP.
 *
 * SECURITY:
 *  - Stores ONLY non-secret identity metadata (`user_id`, `school_id`, `role`).
 *  - Never stores passwords, tokens, API keys, or Super Admin accounts.
 *  - Cleared automatically on logout via `confirmAndPrepareOfflineLogout()`.
 */

const OFFLINE_AUTH_KEY = "nz_offline_auth_v1";

export interface CachedOfflineAuth {
  user_id: string;
  school_id: string;
  role: "school_admin" | "teacher";
  cached_at: string;
}

export function saveCachedOfflineAuth(input: {
  userId: string;
  schoolId: string;
  role: string;
}): void {
  if (typeof window === "undefined") return;
  const role = String(input.role ?? "").trim().toLowerCase();
  if (role !== "school_admin" && role !== "teacher") {
    clearCachedOfflineAuth();
    return;
  }
  const userId = String(input.userId ?? "").trim();
  const schoolId = String(input.schoolId ?? "").trim();
  if (!userId || !schoolId) return;

  try {
    const payload: CachedOfflineAuth = {
      user_id: userId,
      school_id: schoolId,
      role,
      cached_at: new Date().toISOString(),
    };
    window.localStorage.setItem(OFFLINE_AUTH_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getCachedOfflineAuth(): CachedOfflineAuth | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(OFFLINE_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedOfflineAuth>;
    if (
      typeof parsed.user_id !== "string" ||
      typeof parsed.school_id !== "string" ||
      (parsed.role !== "school_admin" && parsed.role !== "teacher")
    ) {
      return null;
    }
    return {
      user_id: parsed.user_id,
      school_id: parsed.school_id,
      role: parsed.role,
      cached_at: typeof parsed.cached_at === "string" ? parsed.cached_at : "",
    };
  } catch {
    return null;
  }
}

export function clearCachedOfflineAuth(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(OFFLINE_AUTH_KEY);
  } catch {
    // Ignore
  }
}
