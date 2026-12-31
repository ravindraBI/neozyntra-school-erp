import crypto from "crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getTodayDateString } from "@/lib/auth/routing";
import { addDaysToDateString } from "@/lib/super-admin/validation";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeMobile(raw: string): string | null {
  const digits = raw.replace(/[^\d]/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return null;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function generateSchoolCode(schoolName: string): string {
  const words = schoolName
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  let prefix = words
    .slice(0, 4)
    .map((w) => w[0])
    .join("");
  if (prefix.length < 2) {
    prefix = (words[0] ?? "SCH").slice(0, 4);
  }
  const num = crypto.randomInt(1000, 9999);
  return `${prefix}${num}`;
}

function isDuplicateAuthUserError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("already been registered") ||
    lower.includes("already registered") ||
    lower.includes("already exists") ||
    lower.includes("duplicate")
  );
}

async function rollbackRegistration(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  authUserId: string | null,
  schoolId: string | null
) {
  if (schoolId) {
    await supabaseAdmin
      .from("school_settings")
      .delete()
      .eq("school_id", schoolId);
    await supabaseAdmin
      .from("academic_sessions")
      .delete()
      .eq("school_id", schoolId);
    await supabaseAdmin
      .from("user_profiles")
      .delete()
      .eq("school_id", schoolId);
    await supabaseAdmin.from("schools").delete().eq("id", schoolId);
  }
  if (authUserId) {
    await supabaseAdmin.auth.admin.deleteUser(authUserId);
  }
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

  const b = (rawBody ?? {}) as Record<string, unknown>;
  const schoolName = String(b.schoolName ?? b.school_name ?? "")
    .trim()
    .slice(0, 120);
  const cityState = String(b.cityState ?? b.city_state ?? "")
    .trim()
    .slice(0, 200);
  const adminName = String(b.adminName ?? b.admin_name ?? "")
    .trim()
    .slice(0, 120);
  const email = String(b.email ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 160);
  const mobile = normalizeMobile(String(b.mobile ?? b.phone ?? ""));
  const password = String(b.password ?? "");

  if (schoolName.length < 3) {
    return NextResponse.json(
      { error: "School Name must be at least 3 characters." },
      { status: 400 }
    );
  }
  if (cityState.length < 2) {
    return NextResponse.json(
      { error: "City / State is required." },
      { status: 400 }
    );
  }
  if (adminName.length < 2) {
    return NextResponse.json(
      { error: "Admin Full Name must be at least 2 characters." },
      { status: 400 }
    );
  }
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }
  if (!mobile) {
    return NextResponse.json(
      { error: "Please enter a valid 10-digit mobile number." },
      { status: 400 }
    );
  }
  if (password.length < 8) {
    return NextResponse.json(
      { error: "Password must be at least 8 characters." },
      { status: 400 }
    );
  }

  const supabaseAdmin = createAdminClient();

  // 1. Validate uniqueness of email & mobile
  const [emailCheck, phoneCheck] = await Promise.all([
    supabaseAdmin
      .from("user_profiles")
      .select("id")
      .ilike("email", escapeLike(email))
      .maybeSingle(),
    supabaseAdmin
      .from("user_profiles")
      .select("id, phone")
      .ilike("phone", `%${mobile}`)
      .limit(5)
      .returns<{ id: string; phone: string | null }[]>(),
  ]);

  if (emailCheck.data) {
    return NextResponse.json(
      { error: "An account with this email address already exists. Please sign in instead." },
      { status: 409 }
    );
  }

  const phoneTaken = (phoneCheck.data ?? []).some(
    (p) => normalizeMobile(p.phone ?? "") === mobile
  );
  if (phoneTaken) {
    return NextResponse.json(
      { error: "An account with this mobile number already exists. Please sign in instead." },
      { status: 409 }
    );
  }

  // 2. Generate a unique school_code (initials + 4 digits)
  let schoolCode = generateSchoolCode(schoolName);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const { data: existingCode } = await supabaseAdmin
      .from("schools")
      .select("id")
      .ilike("school_code", escapeLike(schoolCode))
      .maybeSingle();
    if (!existingCode) break;
    schoolCode = generateSchoolCode(schoolName);
  }

  let createdAuthUserId: string | null = null;
  let createdSchoolId: string | null = null;

  try {
    // 3. Create Supabase Auth user (auto-confirmed so they start immediately)
    const { data: authCreated, error: authErr } =
      await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: adminName,
          role: "school_admin",
          school_code: schoolCode,
        },
      });

    if (authErr || !authCreated.user) {
      const msg = authErr?.message ?? "Failed to create account.";
      return NextResponse.json(
        {
          error: isDuplicateAuthUserError(msg)
            ? "An account with this email address already exists. Please sign in instead."
            : `Registration failed: ${msg}`,
        },
        { status: isDuplicateAuthUserError(msg) ? 409 : 500 }
      );
    }
    createdAuthUserId = authCreated.user.id;

    // 4. Insert schools row on 14-day Free Trial (automatically visible in /super-admin)
    const today = getTodayDateString();
    const trialValidUntil = addDaysToDateString(today, 14);

    const { data: schoolRow, error: schoolErr } = await supabaseAdmin
      .from("schools")
      .insert({
        school_code: schoolCode,
        name: schoolName,
        address: cityState,
        phone: mobile,
        email,
        plan_type: "trial",
        max_students: 100,
        subscription_status: "trial",
        valid_until: trialValidUntil,
      })
      .select("id, school_code, name")
      .single<{ id: string; school_code: string; name: string }>();

    if (schoolErr || !schoolRow) {
      await rollbackRegistration(supabaseAdmin, createdAuthUserId, null);
      return NextResponse.json(
        {
          error: `Could not create school workspace: ${
            schoolErr?.message ?? "Unknown error"
          }`,
        },
        { status: 500 }
      );
    }
    createdSchoolId = schoolRow.id;

    // 5. Create default active academic_session (2026-2027), school_settings & user_profiles
    const [sessionRes, settingsRes, profileRes] = await Promise.all([
      supabaseAdmin.from("academic_sessions").insert({
        school_id: createdSchoolId,
        name: "2026-2027",
        start_date: "2026-04-01",
        end_date: "2027-03-31",
        is_current: true,
      }),
      supabaseAdmin.from("school_settings").insert({
        school_id: createdSchoolId,
        school_start_time: "08:00:00",
        school_end_time: "14:00:00",
        receipt_prefix: "REC",
        tc_prefix: "TC",
        attendance_radius_meters: 150,
        working_days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
        whatsapp_config: {},
      }),
      supabaseAdmin.from("user_profiles").insert({
        id: createdAuthUserId,
        school_id: createdSchoolId,
        full_name: adminName,
        email,
        phone: mobile,
        role: "school_admin",
        is_active: true,
      }),
    ]);

    if (sessionRes.error || settingsRes.error || profileRes.error) {
      const detail =
        sessionRes.error?.message ??
        settingsRes.error?.message ??
        profileRes.error?.message ??
        "Setup failed";
      await rollbackRegistration(
        supabaseAdmin,
        createdAuthUserId,
        createdSchoolId
      );
      return NextResponse.json(
        { error: `Workspace initialization failed: ${detail}` },
        { status: 500 }
      );
    }

    // Best-effort audit log for Super Admin oversight
    await supabaseAdmin.from("audit_logs").insert({
      school_id: createdSchoolId,
      user_id: createdAuthUserId,
      action: "SCHOOL_SELF_REGISTERED",
      entity_type: "school",
      details: {
        school_code: schoolCode,
        school_name: schoolName,
        city_state: cityState,
        admin_name: adminName,
        admin_email: email,
        plan_type: "trial",
        valid_until: trialValidUntil,
      },
    });

    // 6. Sign the new admin straight in so session cookies are attached immediately
    const supabase = await createClient();
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    return NextResponse.json(
      {
        ok: true,
        schoolCode,
        schoolName,
        trialValidUntil,
        redirectTo: signInErr ? "/login" : "/dashboard",
        autoSignedIn: !signInErr,
      },
      { status: 201 }
    );
  } catch (err) {
    await rollbackRegistration(
      supabaseAdmin,
      createdAuthUserId,
      createdSchoolId
    );
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Registration failed: ${err.message}`
            : "Unexpected error during registration.",
      },
      { status: 500 }
    );
  }
}
