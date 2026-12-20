"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export interface SignOutActionState {
  error: string | null;
}

export async function signOutAction(
  _prevState: SignOutActionState
): Promise<SignOutActionState> {
  if (!isSupabaseConfigured()) {
    redirect("/login");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();

  if (error) {
    return {
      error: `Failed to sign out: ${error.message}`,
    };
  }

  redirect("/login");
}
