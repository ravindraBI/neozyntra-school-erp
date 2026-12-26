import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isUserRole,
  type SchoolSummary,
  type UserProfile,
} from "@/types/auth";

export type ProfileErrorCode =
  | "profile_missing"
  | "invalid_role"
  | "account_deactivated"
  | "profile_error";

export interface FetchUserProfileResult {
  profile: UserProfile | null;
  error: string | null;
  errorCode: ProfileErrorCode | null;
}

interface RawSchoolJoin {
  id: string;
  name: string;
  school_code: string;
  subscription_status: string;
  valid_until: string | null;
}

interface RawUserProfileJoinRow {
  id: string;
  full_name: string | null;
  role: string;
  school_id: string | null;
  is_active: boolean | null;
  schools: RawSchoolJoin | RawSchoolJoin[] | null;
}

function unwrapSchoolJoin(
  value: RawSchoolJoin | RawSchoolJoin[] | null | undefined
): SchoolSummary | null {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    school_code: row.school_code,
    subscription_status: row.subscription_status,
    valid_until: row.valid_until,
  };
}

/**
 * Fetches `user_profiles` + linked `schools` row in a SINGLE joined Supabase query
 * through the caller's session-scoped client (RLS enforced).
 */
export async function fetchUserProfile(
  supabase: SupabaseClient,
  userId: string,
  fallbackEmail: string | null = null
): Promise<FetchUserProfileResult> {
  const { data: profileRow, error: profileError } = await supabase
    .from("user_profiles")
    .select(
      "id, full_name, role, school_id, is_active, schools(id, name, school_code, subscription_status, valid_until)"
    )
    .eq("id", userId)
    .maybeSingle<RawUserProfileJoinRow>();

  if (profileError) {
    return {
      profile: null,
      error: `Failed to load user profile: ${profileError.message}`,
      errorCode: "profile_error",
    };
  }

  if (!profileRow) {
    return {
      profile: null,
      error:
        "No user profile is linked to this account. Please contact your administrator.",
      errorCode: "profile_missing",
    };
  }

  if (profileRow.is_active === false) {
    return {
      profile: null,
      error: "Your account has been deactivated. Please contact your administrator.",
      errorCode: "account_deactivated",
    };
  }

  if (!isUserRole(profileRow.role)) {
    return {
      profile: null,
      error: `Unrecognized account role "${profileRow.role}". Please contact your administrator.`,
      errorCode: "invalid_role",
    };
  }

  const school = profileRow.school_id
    ? unwrapSchoolJoin(profileRow.schools)
    : null;

  return {
    profile: {
      id: profileRow.id,
      full_name: profileRow.full_name,
      email: fallbackEmail,
      role: profileRow.role,
      school_id: profileRow.school_id,
      school,
    },
    error: null,
    errorCode: null,
  };
}
