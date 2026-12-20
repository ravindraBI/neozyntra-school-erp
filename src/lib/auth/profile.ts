import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isUserRole,
  type SchoolSummary,
  type UserProfile,
} from "@/types/auth";

export type ProfileErrorCode =
  | "profile_missing"
  | "invalid_role"
  | "profile_error";

export interface FetchUserProfileResult {
  profile: UserProfile | null;
  error: string | null;
  errorCode: ProfileErrorCode | null;
}

interface RawUserProfileRow {
  id: string;
  full_name: string | null;
  role: string;
  school_id: string | null;
}

interface RawSchoolRow {
  id: string;
  name: string;
  school_code: string;
  subscription_status: string;
  valid_until: string | null;
}

/**
 * Fetches the authenticated user's profile from `user_profiles`, and fetches
 * the linked `schools` row if `school_id` is present.
 * Always runs through the caller's session-scoped Supabase client (RLS enforced).
 */
export async function fetchUserProfile(
  supabase: SupabaseClient,
  userId: string,
  fallbackEmail: string | null = null
): Promise<FetchUserProfileResult> {
  const { data: profileRow, error: profileError } = await supabase
    .from("user_profiles")
    .select("id, full_name, role, school_id")
    .eq("id", userId)
    .maybeSingle<RawUserProfileRow>();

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

  if (!isUserRole(profileRow.role)) {
    return {
      profile: null,
      error: `Unrecognized account role "${profileRow.role}". Please contact your administrator.`,
      errorCode: "invalid_role",
    };
  }

  let school: SchoolSummary | null = null;

  if (profileRow.school_id) {
    const { data: schoolRow, error: schoolError } = await supabase
      .from("schools")
      .select("id, name, school_code, subscription_status, valid_until")
      .eq("id", profileRow.school_id)
      .maybeSingle<RawSchoolRow>();

    if (schoolError) {
      return {
        profile: null,
        error: `Failed to load school details: ${schoolError.message}`,
        errorCode: "profile_error",
      };
    }

    if (schoolRow) {
      school = {
        id: schoolRow.id,
        name: schoolRow.name,
        school_code: schoolRow.school_code,
        subscription_status: schoolRow.subscription_status,
        valid_until: schoolRow.valid_until,
      };
    }
  }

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
