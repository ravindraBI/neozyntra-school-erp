import "server-only";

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
 * Verifies the caller has an active authenticated Supabase session AND
 * a `user_profiles` row with `role === 'super_admin'`.
 * MUST be called at the start of every `/api/super-admin/**` handler
 * before touching `createAdminClient()`.
 */
export async function requireSuperAdminApi(): Promise<RequireSuperAdminApiResult> {
  if (!isSupabaseConfigured()) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Supabase environment variables are not configured." },
        { status: 500 }
      ),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Unauthorized. Please sign in to continue." },
        { status: 401 }
      ),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("id, full_name, email, role, is_active")
    .eq("id", user.id)
    .maybeSingle<SuperAdminProfileRow>();

  if (profileError) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: `Failed to verify account role: ${profileError.message}` },
        { status: 500 }
      ),
    };
  }

  if (!profile) {
    return {
      authorized: false,
      response: NextResponse.json(
        { error: "Forbidden. No user profile found for this account." },
        { status: 403 }
      ),
    };
  }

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
      email: profile.email || user.email || "",
      fullName: profile.full_name || user.email || "Super Admin",
      role: "super_admin",
    },
  };
}
