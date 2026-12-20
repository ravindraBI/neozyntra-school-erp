import "server-only";

import { cache } from "react";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export interface AuthorizedSuperAdmin {
  id: string;
  email: string;
  fullName: string;
  role: "super_admin";
}

export type RequireSuperAdminApiResult =
  | { authorized: true; user: AuthorizedSuperAdmin }
  | { authorized: false; response: NextResponse };

interface SuperAdminProfileRow {
  id: string;
  full_name: string | null;
  email: string | null;
  role: string;
  is_active: boolean | null;
}

/**
 * Per-request memoized Super Admin session check (RLS enforced).
 */
export const loadSuperAdminProfile = cache(async () => {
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

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("id, full_name, email, role, is_active")
    .eq("id", user.id)
    .maybeSingle<SuperAdminProfileRow>();

  if (profileError) {
    return { status: "db_error" as const, message: profileError.message };
  }
  if (!profile) {
    return { status: "profile_missing" as const };
  }

  return {
    status: "ok" as const,
    authEmail: user.email ?? "",
    profile,
  };
});

/**
 * Verifies the caller has an active authenticated Supabase session AND
 * a `user_profiles` row with `role === 'super_admin'`.
 * MUST be called at the start of every `/api/super-admin/**` handler
 * before touching `createAdminClient()`.
 */
export async function requireSuperAdminApi(): Promise<RequireSuperAdminApiResult> {
  const loaded = await loadSuperAdminProfile();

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
        { error: `Failed to verify account role: ${loaded.message}` },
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

  const { profile, authEmail } = loaded;

  if (profile.is_active === false) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Forbidden. Your account has been deactivated." },
        { status: 403 }
      ),
    };
  }

  if (profile.role !== "super_admin") {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Forbidden. Super Admin access is required." },
        { status: 403 }
      ),
    };
  }

  return {
    authorized: true,
    user: {
      id: profile.id,
      email: profile.email || authEmail,
      fullName: profile.full_name || authEmail || "Super Admin",
      role: "super_admin",
    },
  };
}
