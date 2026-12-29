import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  hasSupabaseAuthCookie,
  isSupabaseNetworkError,
} from "@/lib/auth/offline";
import { evaluateSubscription, extractDateOnly } from "@/lib/auth/routing";
import {
  isSchoolRole,
  isUserRole,
  type SchoolRole,
  type SubscriptionCheckResult,
} from "@/types/auth";
import type {
  AcademicSessionRecord,
  SchoolDetails,
  SchoolUserProfile,
} from "@/types/school";

export interface PrefetchedSchoolSession {
  id: string;
  school_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  fee_rollover_completed_at?: string | null;
  fee_rollover_by?: string | null;
  created_at: string;
}

export type RequireSchoolUserResult =
  | {
      authorized: true;
      supabase: SupabaseClient;
      profile: SchoolUserProfile;
      school: SchoolDetails;
      subscription: SubscriptionCheckResult;
      /** Academic sessions joined in the same single query as user_profiles + schools. */
      sessions: PrefetchedSchoolSession[];
      /** Pre-resolved active session (cookie -> is_current -> newest) with zero extra DB hit. */
      activeSession: PrefetchedSchoolSession | null;
    }
  | {
      authorized: false;
      response: NextResponse;
    };

interface RawSchoolJoinWithSessions extends SchoolDetails {
  academic_sessions?: PrefetchedSchoolSession[] | null;
}

interface RawSchoolUserProfileJoinRow {
  id: string;
  school_id: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  emp_code: string | null;
  role: string;
  is_active: boolean;
  schools: RawSchoolJoinWithSessions | RawSchoolJoinWithSessions[] | null;
}

function sortSessionsDesc(
  rows: PrefetchedSchoolSession[]
): PrefetchedSchoolSession[] {
  return [...rows]
    .map((s) => ({
      ...s,
      start_date: extractDateOnly(s.start_date) ?? s.start_date,
      end_date: extractDateOnly(s.end_date) ?? s.end_date,
    }))
    .sort((a, b) => {
      if (a.start_date !== b.start_date) {
        return b.start_date.localeCompare(a.start_date);
      }
      return (b.created_at ?? "").localeCompare(a.created_at ?? "");
    });
}

function pickSessionFromList(
  sessions: PrefetchedSchoolSession[],
  preferredId?: string | null
): PrefetchedSchoolSession | null {
  if (sessions.length === 0) return null;
  if (preferredId) {
    const matched = sessions.find((s) => s.id === preferredId);
    if (matched) return matched;
  }
  return sessions.find((s) => s.is_current) ?? sessions[0];
}

/**
 * Per-request memoized auth + SINGLE joined `user_profiles` + `schools` +
 * `academic_sessions` lookup. Eliminates the 3–4 sequential round-trip waterfall
 * across layouts, Teacher routes, and all School API handlers.
 */
export const loadSessionSchoolJoin = cache(async () => {
  if (!isSupabaseConfigured()) {
    return { status: "config_missing" as const };
  }

  const [supabase, cookieStore] = await Promise.all([
    createClient(),
    cookies(),
  ]);
  let user: { id: string; email?: string | null } | null = null;
  let authFailure: unknown = null;

  try {
    const {
      data: { user: verifiedUser },
      error: authError,
    } = await supabase.auth.getUser();
    if (verifiedUser) {
      user = verifiedUser;
    } else if (authError) {
      authFailure = authError;
    }
  } catch (err) {
    authFailure = err;
  }

  if (!user && authFailure && isSupabaseNetworkError(authFailure)) {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.user) {
        user = session.user;
      }
    } catch {
      // Fall through to raw auth cookie check below
    }
    if (!user && hasSupabaseAuthCookie(cookieStore.getAll())) {
      return {
        status: "offline" as const,
        userId: null as string | null,
        authEmail: "",
      };
    }
  }

  if (!user) {
    return { status: "unauthenticated" as const };
  }

  let profileRow: RawSchoolUserProfileJoinRow | null = null;
  let profileError: { message: string } | null = null;

  try {
    const res = await supabase
      .from("user_profiles")
      .select(
        "id, school_id, full_name, email, phone, emp_code, role, is_active, schools(id, school_code, name, logo_url, address, phone, email, plan_type, max_students, subscription_status, valid_until, created_at, updated_at, academic_sessions(id, school_id, name, start_date, end_date, is_current, fee_rollover_completed_at, fee_rollover_by, created_at))"
      )
      .eq("id", user.id)
      .maybeSingle<RawSchoolUserProfileJoinRow>();
    profileRow = res.data;
    profileError = res.error;
  } catch (err) {
    if (isSupabaseNetworkError(err)) {
      return {
        status: "offline" as const,
        userId: user.id,
        authEmail: user.email ?? "",
      };
    }
    return {
      status: "db_error" as const,
      message: err instanceof Error ? err.message : "Database error",
    };
  }

  if (profileError) {
    if (isSupabaseNetworkError(profileError)) {
      return {
        status: "offline" as const,
        userId: user.id,
        authEmail: user.email ?? "",
      };
    }
    return {
      status: "db_error" as const,
      message: profileError.message,
    };
  }

  if (!profileRow) {
    return { status: "profile_missing" as const };
  }

  const rawSchool = Array.isArray(profileRow.schools)
    ? profileRow.schools[0]
    : profileRow.schools;
  const sessions = sortSessionsDesc(rawSchool?.academic_sessions ?? []);
  const cookieSessionId = cookieStore.get("active_session_id")?.value ?? null;
  const activeSession = pickSessionFromList(sessions, cookieSessionId);

  return {
    status: "ok" as const,
    supabase,
    authEmail: user.email ?? "",
    profileRow,
    sessions,
    activeSession,
    cookieSessionId,
  };
});

/**
 * Helper to resolve a session from already-joined `auth.sessions` without
 * issuing an extra DB query.
 */
export function resolvePrefetchedSession(
  sessions: PrefetchedSchoolSession[],
  fallbackSession: PrefetchedSchoolSession | null,
  explicitSessionId?: string | null
): { session: AcademicSessionRecord | PrefetchedSchoolSession | null; error: string | null } {
  const trimmed = (explicitSessionId ?? "").trim();
  if (trimmed) {
    const matched = sessions.find((s) => s.id === trimmed);
    if (!matched) {
      return {
        session: null,
        error: "Selected academic session does not belong to your school.",
      };
    }
    return { session: matched, error: null };
  }
  return { session: fallbackSession, error: null };
}

/**
 * Verifies the caller has an active authenticated session, belongs to a school
 * (`school_id !== null`), satisfies optional `allowedRoles`, and has a valid
 * subscription (`active` or `trial` AND `valid_until >= today` in IST).
 * Uses ONE joined Supabase query via the session-scoped anon client (RLS enforced).
 */
export async function requireSchoolUser(
  allowedRoles?: readonly SchoolRole[]
): Promise<RequireSchoolUserResult> {
  const loaded = await loadSessionSchoolJoin();

  if (loaded.status === "config_missing") {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Supabase environment variables are not configured." },
        { status: 500 }
      ),
    };
  }

  if (loaded.status === "unauthenticated") {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Unauthorized. Please sign in to continue." },
        { status: 401 }
      ),
    };
  }

  if (loaded.status === "offline") {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Offline — unable to reach Supabase.", offline: true },
        { status: 503 }
      ),
    };
  }

  if (loaded.status === "db_error") {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: `Failed to verify user profile: ${loaded.message}` },
        { status: 500 }
      ),
    };
  }

  if (loaded.status === "profile_missing") {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Forbidden. No user profile found for this account." },
        { status: 403 }
      ),
    };
  }

  const { supabase, authEmail, profileRow } = loaded;

  if (profileRow.is_active === false) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Forbidden. Your account has been deactivated." },
        { status: 403 }
      ),
    };
  }

  if (!isUserRole(profileRow.role) || !isSchoolRole(profileRow.role)) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Forbidden. This endpoint is restricted to school users." },
        { status: 403 }
      ),
    };
  }

  if (!profileRow.school_id) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Forbidden. Your account is not linked to any school." },
        { status: 403 }
      ),
    };
  }

  if (
    allowedRoles &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(profileRow.role)
  ) {
    return {
      authorized: false,
      response: NextResponse.json(
        {
          error:
            "Forbidden. You do not have permission to perform this action.",
        },
        { status: 403 }
      ),
    };
  }

  const joinedSchool = Array.isArray(profileRow.schools)
    ? profileRow.schools[0]
    : profileRow.schools;

  if (!joinedSchool) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Forbidden. Linked school record could not be found." },
        { status: 403 }
      ),
    };
  }

  const normalizedSchool: SchoolDetails = {
    id: joinedSchool.id,
    school_code: joinedSchool.school_code,
    name: joinedSchool.name,
    logo_url: joinedSchool.logo_url,
    address: joinedSchool.address,
    phone: joinedSchool.phone,
    email: joinedSchool.email,
    plan_type: joinedSchool.plan_type,
    max_students: joinedSchool.max_students,
    subscription_status: joinedSchool.subscription_status,
    valid_until:
      extractDateOnly(joinedSchool.valid_until) ?? joinedSchool.valid_until,
    created_at: joinedSchool.created_at,
    updated_at: joinedSchool.updated_at,
  };

  const subscription = evaluateSubscription({
    id: normalizedSchool.id,
    name: normalizedSchool.name,
    school_code: normalizedSchool.school_code,
    subscription_status: normalizedSchool.subscription_status,
    valid_until: normalizedSchool.valid_until,
  });

  if (!subscription.isValid) {
    return {
      authorized: false,
      response: NextResponse.json(
        {
          error:
            subscription.reason === "suspended"
              ? "School subscription is suspended."
              : "School subscription has expired.",
          reason: subscription.reason,
        },
        { status: 403 }
      ),
    };
  }

  return {
    authorized: true,
    supabase,
    profile: {
      id: profileRow.id,
      school_id: profileRow.school_id,
      full_name: profileRow.full_name,
      email: profileRow.email || authEmail,
      phone: profileRow.phone,
      emp_code: profileRow.emp_code,
      role: profileRow.role,
      is_active: profileRow.is_active,
    },
    school: normalizedSchool,
    subscription,
    sessions: loaded.sessions,
    activeSession: loaded.activeSession,
  };
}
