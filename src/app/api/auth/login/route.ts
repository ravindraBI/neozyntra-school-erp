import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchUserProfile } from "@/lib/auth/profile";
import { resolveHomePath } from "@/lib/auth/routing";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeMobileIdentifier(raw: string): string | null {
  const digits = raw.replace(/[^\d]/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return null;
}

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        error:
          "Supabase is not configured yet. Add your project keys in .env.local.",
      },
      { status: 503 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const rawIdentifier = String(body.identifier ?? body.email ?? "").trim();
  const password = String(body.password ?? "");

  if (!rawIdentifier || !password) {
    return NextResponse.json(
      { error: "Please enter your email address or mobile number and password." },
      { status: 400 }
    );
  }

  let resolvedEmail = "";

  if (rawIdentifier.includes("@")) {
    const candidate = rawIdentifier.toLowerCase();
    if (!EMAIL_RE.test(candidate)) {
      return NextResponse.json(
        { error: "Please enter a valid email address or 10-digit mobile number." },
        { status: 400 }
      );
    }
    resolvedEmail = candidate;
  } else {
    const mobile = normalizeMobileIdentifier(rawIdentifier);
    if (!mobile) {
      return NextResponse.json(
        { error: "Please enter a valid email address or 10-digit mobile number." },
        { status: 400 }
      );
    }

    // Lookup matching active user email strictly server-side; never expose email to client
    const supabaseAdmin = createAdminClient();
    const { data: candidates, error: lookupErr } = await supabaseAdmin
      .from("user_profiles")
      .select("email, phone, is_active")
      .eq("is_active", true)
      .ilike("phone", `%${mobile}`)
      .limit(10)
      .returns<{ email: string; phone: string | null; is_active: boolean }[]>();

    if (lookupErr) {
      return NextResponse.json(
        { error: "Unable to verify login right now. Please try again." },
        { status: 500 }
      );
    }

    const exactMatches = (candidates ?? []).filter((c) => {
      const normalized = normalizeMobileIdentifier(c.phone ?? "");
      return normalized === mobile && Boolean(c.email);
    });

    if (exactMatches.length === 0) {
      return NextResponse.json(
        { error: "Invalid email/mobile number or password." },
        { status: 401 }
      );
    }

    if (exactMatches.length > 1) {
      return NextResponse.json(
        {
          error:
            "This mobile number is linked to multiple accounts. Please sign in using your email address.",
        },
        { status: 409 }
      );
    }

    resolvedEmail = exactMatches[0].email.trim().toLowerCase();
  }

  const supabase = await createClient();
  const { data: authData, error: authError } =
    await supabase.auth.signInWithPassword({
      email: resolvedEmail,
      password,
    });

  if (authError || !authData.user) {
    return NextResponse.json(
      { error: "Invalid email/mobile number or password." },
      { status: 401 }
    );
  }

  const { profile, error: profileError } = await fetchUserProfile(
    supabase,
    authData.user.id,
    authData.user.email ?? resolvedEmail
  );

  if (!profile) {
    await supabase.auth.signOut();
    return NextResponse.json(
      {
        error:
          profileError ??
          "Your user profile could not be verified. Please contact your administrator.",
      },
      { status: 403 }
    );
  }

  const redirectTo = resolveHomePath(profile);
  return NextResponse.json({ ok: true, redirectTo }, { status: 200 });
}
