import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  hasSupabaseAuthCookie,
  isSupabaseNetworkError,
} from "@/lib/auth/offline";
import { fetchUserProfile } from "@/lib/auth/profile";
import { resolveHomePath } from "@/lib/auth/routing";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (!isSupabaseConfigured()) {
    redirect("/login?error=config_missing");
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
        redirect("/dashboard");
      }
    } catch {
      // Fall through to raw auth cookie check below
    }
    if (hasSupabaseAuthCookie(cookieStore.getAll())) {
      redirect("/dashboard");
    }
  }

  if (!user) {
    redirect("/login");
  }

  let profile = null;
  let errorCode: string | null = null;

  try {
    const res = await fetchUserProfile(supabase, user.id, user.email ?? null);
    profile = res.profile;
    errorCode = res.errorCode;
    if (!profile && res.error && isSupabaseNetworkError(res.error)) {
      redirect("/dashboard");
    }
  } catch (err) {
    if (isSupabaseNetworkError(err)) {
      redirect("/dashboard");
    }
    errorCode = "profile_error";
  }

  if (!profile) {
    redirect(`/login?error=${errorCode ?? "profile_error"}`);
  }

  redirect(resolveHomePath(profile));
}
