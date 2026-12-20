import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchUserProfile } from "@/lib/auth/profile";
import { evaluateSubscription, resolveHomePath } from "@/lib/auth/routing";
import type { SubscriptionCheckResult, UserProfile } from "@/types/auth";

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
