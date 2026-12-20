import "server-only";

import { cache } from "react";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { evaluateSubscription, extractDateOnly } from "@/lib/auth/routing";
import {
  isSchoolRole,
  isUserRole,
  type SchoolRole,
  type SubscriptionCheckResult,
} from "@/types/auth";
import type { SchoolDetails, SchoolUserProfile } from "@/types/school";

export type RequireSchoolUserResult =
  | {
      authorized: true;
      supabase: SupabaseClient;
      profile: SchoolUserProfile;
      school: SchoolDetails;
      subscription: SubscriptionCheckResult;
    }
  | {
      authorized: false;
      response: NextResponse;
    };

interface RawSchoolUserProfileJoinRow {
  id: string;
  school_id: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  emp_code: string | null;
  role: string;
  is_active: boolean;
  schools: SchoolDetails | SchoolDetails[] | null;
}

/**
 * Per-request memoized auth + joined `user_profiles` + `schools` lookup.
 * Prevents duplicate DB queries if both layout and page check auth in one render.
 */
export const loadSessionSchoolJoin = cache(async () => {
  if (!isSupabaseConfigured()) {
    return { status: "config_missing" as const };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { status: "unauthenticated" as const };
  }

  const { data: profileRow, error: profileError } = await supabase
    .from("user_profiles")
    .select(
      "id, school_id, full_name, email, phone, emp_code, role, is_active, schools(id, school_code, name, logo_url, address, phone, email, plan_type, max_students, subscription_status, valid_until, created_at, updated_at)"
    )
    .eq("id", user.id)
    .maybeSingle<RawSchoolUserProfileJoinRow>();

  if (profileError) {
    return {
      status: "db_error" as const,
      message: profileError.message,
    };
  }

  if (!profileRow) {
    return { status: "profile_missing" as const };
  }

  return {
    status: "ok" as const,
    supabase,
    authEmail: user.email ?? "",
    profileRow,
  };
});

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
    ...joinedSchool,
    valid_until:
      extractDateOnly(joinedSchool.valid_until) ?? joinedSchool.valid_until,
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
  };
}
