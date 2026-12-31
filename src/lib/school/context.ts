import "server-only";

import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { extractDateOnly } from "@/lib/auth/routing";
import type {
  AcademicSessionRecord,
  SchoolContextPayload,
  SchoolDetails,
  SchoolSettingsRecord,
  SchoolUserProfile,
} from "@/types/school";
import type { SubscriptionCheckResult } from "@/types/auth";

export const ACTIVE_SESSION_COOKIE = "active_session_id";

export function resolveActiveSessionId(
  sessions: AcademicSessionRecord[],
  preferredSessionId?: string | null
): string | null {
  if (sessions.length === 0) {
    return null;
  }
  if (
    preferredSessionId &&
    sessions.some((session) => session.id === preferredSessionId)
  ) {
    return preferredSessionId;
  }
  const current = sessions.find((session) => session.is_current);
  return current ? current.id : sessions[0].id;
}

/**
 * Loads school settings and academic sessions for a verified school user
 * using their session-scoped Supabase client (RLS enforced).
 * Reuses `prefetchedSessions` from `loadSessionSchoolJoin()` when provided to avoid
 * an extra round-trip to `academic_sessions`.
 */
export async function loadSchoolContextData(
  supabase: SupabaseClient,
  school: SchoolDetails,
  profile: SchoolUserProfile,
  subscription: SubscriptionCheckResult,
  prefetchedSessions?: AcademicSessionRecord[]
): Promise<SchoolContextPayload> {
  const settingsPromise = supabase
    .from("school_settings")
    .select(
      "id, school_id, school_start_time, school_end_time, receipt_prefix, tc_prefix, tagline, principal_signature_url, school_stamp_url, ui_preferences, whatsapp_templates, fee_config, grading_scale, hall_ticket_config, udise_code, short_name, working_days, campus_lat, campus_lng, attendance_radius_meters, whatsapp_config, updated_at"
    )
    .eq("school_id", school.id)
    .maybeSingle<SchoolSettingsRecord>();

  const [settingsRes, sessionsRes, cookieStore] = await Promise.all([
    settingsPromise,
    prefetchedSessions
      ? Promise.resolve({ data: prefetchedSessions, error: null })
      : supabase
          .from("academic_sessions")
          .select(
            "id, school_id, name, start_date, end_date, is_current, fee_rollover_completed_at, fee_rollover_by, created_at"
          )
          .eq("school_id", school.id)
          .order("start_date", { ascending: false })
          .order("created_at", { ascending: false })
          .returns<AcademicSessionRecord[]>(),
    cookies(),
  ]);

  if (settingsRes.error) {
    throw new Error(
      `Failed to load school settings: ${settingsRes.error.message}`
    );
  }
  if (sessionsRes.error) {
    throw new Error(
      `Failed to load academic sessions: ${sessionsRes.error.message}`
    );
  }

  const sessions = (sessionsRes.data ?? []).map((row) => ({
    ...row,
    start_date: extractDateOnly(row.start_date) ?? row.start_date,
    end_date: extractDateOnly(row.end_date) ?? row.end_date,
  }));

  const preferredId = cookieStore.get(ACTIVE_SESSION_COOKIE)?.value ?? null;
  const activeSessionId = resolveActiveSessionId(sessions, preferredId);

  return {
    school: {
      ...school,
      valid_until: extractDateOnly(school.valid_until) ?? school.valid_until,
    },
    settings: settingsRes.data ?? null,
    sessions,
    profile,
    subscription,
    activeSessionId,
  };
}
