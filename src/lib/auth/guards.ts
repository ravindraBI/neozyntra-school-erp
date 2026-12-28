import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchUserProfile } from "@/lib/auth/profile";
import { loadSessionSchoolJoin } from "@/lib/auth/require-school-user";
import {
  evaluateSubscription,
  extractDateOnly,
  resolveHomePath,
} from "@/lib/auth/routing";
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

const loadAuthenticatedProfile = cache(async (): Promise<UserProfile> => {
  if (!isSupabaseConfigured()) {
    redirect("/login?error=config_missing");
  }

  const supabase = await createClient();
  let user: { id: string; email?: string | null } | null = null;
  const {
    data: { user: verifiedUser },
    error: userError,
  } = await supabase.auth.getUser();

  if (verifiedUser) {
    user = verifiedUser;
  } else if (userError) {
    const errName = String((userError as { name?: string }).name ?? "").toLowerCase();
    const errMsg = String(userError.message ?? "").toLowerCase();
    const errStatus = Number((userError as { status?: number }).status ?? -1);
    const isNetworkErr =
      errName.includes("retryable") ||
      errStatus === 0 ||
      errStatus === 502 ||
      errStatus === 503 ||
      errStatus === 504 ||
      errMsg.includes("fetch failed") ||
      errMsg.includes("network") ||
      errMsg.includes("enotfound") ||
      errMsg.includes("etimedout") ||
      errMsg.includes("econnrefused") ||
      errMsg.includes("eai_again");
    if (isNetworkErr) {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.user) {
        user = session.user;
      }
    }
  }

  if (!user) {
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
});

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

/**
 * Memoized single-query SSR guard for `/dashboard/layout.tsx`.
 * Uses `loadSessionSchoolJoin()` (React `cache()` + single joined query).
 */
export const requireActiveSchoolContext = cache(
  async (): Promise<SchoolContextPayload> => {
    const loaded = await loadSessionSchoolJoin();

    if (loaded.status === "config_missing") {
      redirect("/login?error=config_missing");
    }
    if (loaded.status === "unauthenticated") {
      redirect("/login");
    }
    if (loaded.status === "db_error" || loaded.status === "profile_missing") {
      redirect("/login?error=profile_missing");
    }

    const { supabase, authEmail, profileRow } = loaded;

    if (profileRow.role === "super_admin") {
      redirect("/super-admin");
    }

    if (profileRow.role === "teacher") {
      redirect("/teacher");
    }

    if (profileRow.is_active === false) {
      redirect("/login?error=account_deactivated");
    }

    if (
      !profileRow.school_id ||
      !isUserRole(profileRow.role) ||
      !isSchoolRole(profileRow.role)
    ) {
      redirect("/login?error=invalid_role");
    }

    const joinedSchool = Array.isArray(profileRow.schools)
      ? profileRow.schools[0]
      : profileRow.schools;

    if (!joinedSchool) {
      redirect("/subscription-locked");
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
      redirect("/subscription-locked");
    }

    const schoolUser: SchoolUserProfile = {
      id: profileRow.id,
      school_id: profileRow.school_id,
      full_name: profileRow.full_name,
      email: profileRow.email || authEmail,
      phone: profileRow.phone,
      emp_code: profileRow.emp_code,
      role: profileRow.role,
      is_active: profileRow.is_active,
    };

    return loadSchoolContextData(
      supabase,
      normalizedSchool,
      schoolUser,
      subscription,
      loaded.sessions
    );
  }
);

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
