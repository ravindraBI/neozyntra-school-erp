"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchUserProfile } from "@/lib/auth/profile";
import { resolveHomePath } from "@/lib/auth/routing";

export interface LoginActionState {
  error: string | null;
  email: string;
}

export async function signInAction(
  _prevState: LoginActionState,
  formData: FormData
): Promise<LoginActionState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return {
      error: "Please enter both your email address and password.",
      email,
    };
  }

  if (!isSupabaseConfigured()) {
    return {
      error:
        "Supabase is not configured yet. Copy .env.local.example to .env.local and add your Supabase project keys.",
      email,
    };
  }

  const supabase = await createClient();
  const { data: authData, error: authError } =
    await supabase.auth.signInWithPassword({
      email,
      password,
    });

  if (authError || !authData.user) {
    return {
      error:
        authError?.message ??
        "Unable to sign in. Please check your email and password.",
      email,
    };
  }

  const { profile, error: profileError } = await fetchUserProfile(
    supabase,
    authData.user.id,
    authData.user.email ?? email
  );

  if (!profile) {
    await supabase.auth.signOut();
    return {
      error:
        profileError ??
        "Your user profile could not be verified. Please contact your administrator.",
      email,
    };
  }

  const destination = resolveHomePath(profile);
  redirect(destination);
}
