import "server-only";

import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadSessionSchoolJoin } from "@/lib/auth/require-school-user";
import { ACTIVE_SESSION_COOKIE } from "@/lib/school/context";
import { isValidUuid } from "@/lib/super-admin/validation";

export interface ResolvedSession {
  id: string;
  name: string;
  is_current: boolean;
}

/**
 * Resolves the active academic session strictly belonging to `schoolId`.
 * Reuses per-request joined `academic_sessions` from `loadSessionSchoolJoin()`
 * so API routes avoid an extra round-trip to Postgres.
 * Priority: explicit query/body sessionId -> `active_session_id` cookie -> `is_current` session -> newest session.
 */
export async function resolveSchoolSession(
  supabase: SupabaseClient,
  schoolId: string,
  explicitSessionId?: string | null
): Promise<{ session: ResolvedSession | null; error: string | null }> {
  let list: ResolvedSession[] | null = null;
  let cookieId: string | undefined;

  const loaded = await loadSessionSchoolJoin();
  if (loaded.status === "ok" && loaded.profileRow.school_id === schoolId) {
    list = loaded.sessions.map((s) => ({
      id: s.id,
      name: s.name,
      is_current: s.is_current,
    }));
    cookieId = loaded.cookieSessionId ?? undefined;
  }

  if (list === null) {
    const [sessionsRes, cookieStore] = await Promise.all([
      supabase
        .from("academic_sessions")
        .select("id, name, is_current")
        .eq("school_id", schoolId)
        .order("start_date", { ascending: false })
        .order("created_at", { ascending: false })
        .returns<ResolvedSession[]>(),
      cookies(),
    ]);

    if (sessionsRes.error) {
      return { session: null, error: sessionsRes.error.message };
    }
    list = sessionsRes.data ?? [];
    cookieId = cookieStore.get(ACTIVE_SESSION_COOKIE)?.value;
  }

  if (list.length === 0) {
    return { session: null, error: null };
  }

  if (explicitSessionId && isValidUuid(explicitSessionId)) {
    const matched = list.find((s) => s.id === explicitSessionId);
    if (!matched) {
      return {
        session: null,
        error: "Selected academic session does not belong to your school.",
      };
    }
    return { session: matched, error: null };
  }

  if (cookieId) {
    const fromCookie = list.find((s) => s.id === cookieId);
    if (fromCookie) {
      return { session: fromCookie, error: null };
    }
  }

  const current = list.find((s) => s.is_current);
  return { session: current ?? list[0], error: null };
}
