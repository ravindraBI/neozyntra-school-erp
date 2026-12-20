import "server-only";

import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ACTIVE_SESSION_COOKIE } from "@/lib/school/context";
import { isValidUuid } from "@/lib/super-admin/validation";

export interface ResolvedSession {
  id: string;
  name: string;
  is_current: boolean;
}

/**
 * Resolves the active academic session strictly belonging to `schoolId`.
 * Priority: explicit query/body sessionId -> `active_session_id` cookie -> `is_current` session -> newest session.
 */
export async function resolveSchoolSession(
  supabase: SupabaseClient,
  schoolId: string,
  explicitSessionId?: string | null
): Promise<{ session: ResolvedSession | null; error: string | null }> {
  const { data: sessions, error } = await supabase
    .from("academic_sessions")
    .select("id, name, is_current")
    .eq("school_id", schoolId)
    .order("start_date", { ascending: false })
    .order("created_at", { ascending: false })
    .returns<ResolvedSession[]>();

  if (error) {
    return { session: null, error: error.message };
  }

  const list = sessions ?? [];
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

  const cookieStore = await cookies();
  const cookieId = cookieStore.get(ACTIVE_SESSION_COOKIE)?.value;
  if (cookieId) {
    const fromCookie = list.find((s) => s.id === cookieId);
    if (fromCookie) {
      return { session: fromCookie, error: null };
    }
  }

  const current = list.find((s) => s.is_current);
  return { session: current ?? list[0], error: null };
}
