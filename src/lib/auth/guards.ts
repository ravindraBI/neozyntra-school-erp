import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchUserProfile } from "@/lib/auth/profile";
import { evaluateSubscription, extractDateOnly, resolveHomePath } from "@/lib/auth/routing";
import { loadSchoolContextData } from "@/lib/school/context";
import {
  isSchoolRole,
  isUserRole,
  type SubscriptionCheckResult,
  type UserProfile,
} from "@/types/auth";
import type {
  SchoolContextPayload,
  SchoolDetails,
  SchoolUserProfile,
} from "@/types/school";

export interface AuthenticatedContext {
  profile: UserProfile;
  subscription: SubscriptionCheckResult | null;
}

async function loadAuthenticatedProfile(): Promise<UserProfile> {
  if (!isSupabaseConfigured()) {
    redirect("/login?error=config_missing");
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/login");
  }

  const { profile, errorCode } = await fetchUserProfile(
    supabase,
    user.id,
    user.email ?? null
  );

  if (!profile) {
    redirect(`/login?error=${errorCode ?? "profile_error"}`);
  }

  return profile;
}

export async function requireSuperAdmin(): Promise<UserProfile> {
  const profile = await loadAuthenticatedProfile();

  if (profile.role !== "super_admin") {
    redirect(resolveHomePath(profile));
  }

  return profile;
}

export async function requireActiveSchoolUser(): Promise<{
  profile: UserProfile;
  subscription: SubscriptionCheckResult;
}> {
  const profile = await loadAuthenticatedProfile();

  if (profile.role === "super_admin") {
    redirect("/super-admin");
  }

  const subscription = evaluateSubscription(profile.school);
  if (!subscription.isValid) {
    redirect("/subscription-locked");
  }

  return { profile, subscription };
}

export async function requireActiveSchoolContext(): Promise<SchoolContextPayload> {
  if (!isSupabaseConfigured()) {
    redirect("/login?error=config_missing");
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/login");
  }

  const { data: profileRow, error: profileError } = await supabase
    .from("user_profiles")
    .select("id, school_id, full_name, email, phone, emp_code, role, is_active")
    .eq("id", user.id)
    .maybeSingle<{
      id: string;
      school_id: string | null;
      full_name: string;
      email: string;
      phone: string | null;
      emp_code: string | null;
      role: string;
      is_active: boolean;
    }>();

  if (profileError || !profileRow) {
    redirect("/login?error=profile_missing");
  }

  if (profileRow.role === "super_admin") {
    redirect("/super-admin");
  }

  if (
    profileRow.is_active === false ||
    !profileRow.school_id ||
    !isUserRole(profileRow.role) ||
    !isSchoolRole(profileRow.role)
  ) {
    redirect("/login?error=invalid_role");
  }

  const { data: schoolRow, error: schoolError } = await supabase
    .from("schools")
    .select(
      "id, school_code, name, logo_url, address, phone, email, plan_type, max_students, subscription_status, valid_until, created_at, updated_at"
    )
    .eq("id", profileRow.school_id)
    .maybeSingle<SchoolDetails>();

  if (schoolError || !schoolRow) {
    redirect("/subscription-locked");
  }

  const normalizedSchool: SchoolDetails = {
    ...schoolRow,
    valid_until: extractDateOnly(schoolRow.valid_until) ?? schoolRow.valid_until,
  };

  const subscription = evaluateSubscription({
    id: normalizedSchool.id,
    name: normalizedSchool.name,
    school_code: normalizedSchool.school_code,
    subscription_status: normalizedSchool.subscription_status,
    valid_until: normalizedSchool.valid_until,
  });

  if (!subscription.isValid) {
    redirect("/subscription-locked");
  }

  const schoolUser: SchoolUserProfile = {
    id: profileRow.id,
    school_id: profileRow.school_id,
    full_name: profileRow.full_name,
    email: profileRow.email || user.email || "",
    phone: profileRow.phone,
    emp_code: profileRow.emp_code,
    role: profileRow.role as SchoolUserProfile["role"],
    is_active: profileRow.is_active,
  };

  return loadSchoolContextData(supabase, normalizedSchool, schoolUser, subscription);
}

export async function requireSubscriptionLockedUser(): Promise<{
  profile: UserProfile;
  subscription: SubscriptionCheckResult;
}> {
  const profile = await loadAuthenticatedProfile();

  if (profile.role === "super_admin") {
    redirect("/super-admin");
  }

  const subscription = evaluateSubscription(profile.school);
  if (subscription.isValid) {
    redirect("/dashboard");
  }

  return { profile, subscription };
}
