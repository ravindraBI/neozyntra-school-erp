import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchUserProfile } from "@/lib/auth/profile";
import { isSupabaseNetworkError } from "@/lib/auth/offline";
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

const loadAuthenticatedProfile = cache(
  async (allowOfflineFallback = true): Promise<UserProfile> => {
    if (!isSupabaseConfigured()) {
      redirect("/login?error=config_missing");
    }

    const supabase = await createClient();
    let user: { id: string; email?: string | null } | null = null;
    let authFailure: unknown = null;

    try {
      const {
        data: { user: verifiedUser },
        error: userError,
      } = await supabase.auth.getUser();
      if (verifiedUser) {
        user = verifiedUser;
      } else if (userError) {
        authFailure = userError;
      }
    } catch (err) {
      authFailure = err;
    }

    if (
      !user &&
      allowOfflineFallback &&
      authFailure &&
      isSupabaseNetworkError(authFailure)
    ) {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.user) {
          user = session.user;
        }
      } catch {
        // Leave user null if session lookup also fails
      }
    }

    if (!user) {
      redirect("/login");
    }

    try {
      const { profile, error, errorCode } = await fetchUserProfile(
        supabase,
        user.id,
        user.email ?? null
      );

      if (!profile) {
        if (allowOfflineFallback && error && isSupabaseNetworkError(error)) {
          redirect("/dashboard");
        }
        redirect(`/login?error=${errorCode ?? "profile_error"}`);
      }

      return profile;
    } catch (err) {
      if (allowOfflineFallback && isSupabaseNetworkError(err)) {
        redirect("/dashboard");
      }
      redirect("/login?error=profile_error");
    }
  }
);

export async function requireSuperAdmin(): Promise<UserProfile> {
  // Super Admin remains strictly online-only.
  const profile = await loadAuthenticatedProfile(false);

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
    if (loaded.status === "offline") {
      return {
        isOfflineFallback: true,
        school: {
          id: "",
          school_code: "",
          name: "Offline Mode",
          logo_url: null,
          address: null,
          phone: null,
          email: null,
          plan_type: "standard",
          max_students: 0,
          subscription_status: "active",
          valid_until: "",
          created_at: "",
          updated_at: "",
        },
        settings: null,
        sessions: [],
        profile: {
          id: loaded.userId ?? "",
          school_id: "",
          full_name: "Offline User",
          email: loaded.authEmail,
          phone: null,
          emp_code: null,
          role: "school_admin",
          is_active: true,
        },
        subscription: {
          isValid: true,
          reason: null,
          normalizedStatus: "active",
          validUntilDate: null,
          todayDate: new Date().toISOString().slice(0, 10),
        },
        activeSessionId: null,
      };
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
