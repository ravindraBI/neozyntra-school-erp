import { NextResponse } from "next/server";
import { requireSuperAdminApi } from "@/lib/auth/require-super-admin";
import { getTodayDateString } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getSchoolsDirectory,
  toSchoolDirectoryItem,
  type RawSchoolRecord,
} from "@/lib/super-admin/schools-data";
import { validateOnboardSchoolPayload } from "@/lib/super-admin/validation";

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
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

async function rollbackOnboarding(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  authUserId: string | null,
  schoolId: string | null
): Promise<string[]> {
  const errors: string[] = [];

  if (schoolId) {
    const { error: settingsErr } = await supabaseAdmin
      .from("school_settings")
      .delete()
      .eq("school_id", schoolId);
    if (settingsErr) errors.push(`school_settings: ${settingsErr.message}`);

    const { error: sessionErr } = await supabaseAdmin
      .from("academic_sessions")
      .delete()
      .eq("school_id", schoolId);
    if (sessionErr) errors.push(`academic_sessions: ${sessionErr.message}`);

    const { error: profileErr } = await supabaseAdmin
      .from("user_profiles")
      .delete()
      .eq("school_id", schoolId);
    if (profileErr) errors.push(`user_profiles: ${profileErr.message}`);

    const { error: schoolErr } = await supabaseAdmin
      .from("schools")
      .delete()
      .eq("id", schoolId);
    if (schoolErr) errors.push(`schools: ${schoolErr.message}`);
  }

  if (authUserId) {
    const { error: authErr } =
      await supabaseAdmin.auth.admin.deleteUser(authUserId);
    if (authErr) errors.push(`auth.users: ${authErr.message}`);
  }

  return errors;
}

export async function GET() {
  const auth = await requireSuperAdminApi();
  if (!auth.authorized) {
    return auth.response;
  }

  try {
    const supabaseAdmin = createAdminClient();
    const data = await getSchoolsDirectory(supabaseAdmin);
    return NextResponse.json(data, {
      status: 200,
      headers: {
        "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load schools.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireSuperAdminApi();
  if (!auth.authorized) {
    return auth.response;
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

  const validation = validateOnboardSchoolPayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const supabaseAdmin = createAdminClient();

  // Pre-check uniqueness for school_code and adminEmail before creating Auth user.
  const [existingSchoolRes, existingProfileRes] = await Promise.all([
    supabaseAdmin
      .from("schools")
      .select("id, school_code")
      .ilike("school_code", escapeLikePattern(input.schoolCode))
      .maybeSingle(),
    supabaseAdmin
      .from("user_profiles")
      .select("id, email")
      .ilike("email", escapeLikePattern(input.adminEmail))
      .maybeSingle(),
  ]);

  if (existingSchoolRes.error) {
    return NextResponse.json(
      {
        error: `Failed to verify school code uniqueness: ${existingSchoolRes.error.message}`,
      },
      { status: 500 }
    );
  }
  if (existingSchoolRes.data) {
    return NextResponse.json(
      { error: `School code "${input.schoolCode}" is already in use.` },
      { status: 409 }
    );
  }

  if (existingProfileRes.error) {
    return NextResponse.json(
      {
        error: `Failed to verify admin email uniqueness: ${existingProfileRes.error.message}`,
      },
      { status: 500 }
    );
  }
  if (existingProfileRes.data) {
    return NextResponse.json(
      {
        error: `An account with email "${input.adminEmail}" already exists.`,
      },
      { status: 409 }
    );
  }

  const subscriptionStatus = input.planType === "trial" ? "trial" : "active";
  let createdAuthUserId: string | null = null;
  let createdSchoolId: string | null = null;

  try {
    // Step A: Create Supabase Auth user (email confirmed immediately).
    const { data: createdAuth, error: authCreateError } =
      await supabaseAdmin.auth.admin.createUser({
        email: input.adminEmail,
        password: input.adminPassword,
        email_confirm: true,
        user_metadata: {
          full_name: input.adminName,
          role: "school_admin",
          school_code: input.schoolCode,
        },
      });

    if (authCreateError || !createdAuth.user) {
      const msg = authCreateError?.message ?? "Failed to create Auth user.";
      return NextResponse.json(
        {
          error: isDuplicateAuthUserError(msg)
            ? `An authentication account with email "${input.adminEmail}" already exists.`
            : `Step A (Auth user creation) failed: ${msg}`,
        },
        { status: isDuplicateAuthUserError(msg) ? 409 : 500 }
      );
    }

    createdAuthUserId = createdAuth.user.id;

    // Step B: Insert into schools.
    const { data: schoolRow, error: schoolError } = await supabaseAdmin
      .from("schools")
      .insert({
        school_code: input.schoolCode,
        name: input.schoolName,
        phone: input.phone ?? null,
        address: input.address ?? null,
        email: input.adminEmail,
        plan_type: input.planType,
        max_students: input.maxStudents,
        subscription_status: subscriptionStatus,
        valid_until: input.validUntil,
      })
      .select(
        "id, school_code, name, logo_url, address, phone, email, plan_type, max_students, subscription_status, valid_until, created_at, updated_at"
      )
      .single<RawSchoolRecord>();

    if (schoolError || !schoolRow) {
      const rollbackErrors = await rollbackOnboarding(
        supabaseAdmin,
        createdAuthUserId,
        null
      );
      const isUnique = schoolError?.code === "23505";
      return NextResponse.json(
        {
          error: isUnique
            ? `School code "${input.schoolCode}" is already in use.`
            : `Step B (School creation) failed and was rolled back: ${
                schoolError?.message ?? "Unknown error"
              }`,
          ...(rollbackErrors.length > 0 ? { rollbackErrors } : {}),
        },
        { status: isUnique ? 409 : 500 }
      );
    }

    createdSchoolId = schoolRow.id;

    // Step C: Insert default academic_sessions (is_current: true) and default school_settings.
    const [sessionRes, settingsRes] = await Promise.all([
      supabaseAdmin
        .from("academic_sessions")
        .insert({
          school_id: createdSchoolId,
          name: input.sessionName,
          start_date: input.sessionStartDate,
          end_date: input.sessionEndDate,
          is_current: true,
        })
        .select("id, name, start_date, end_date, is_current")
        .single(),
      supabaseAdmin.from("school_settings").insert({
        school_id: createdSchoolId,
        school_start_time: "08:00:00",
        school_end_time: "14:00:00",
        receipt_prefix: "REC",
        tc_prefix: "TC",
        whatsapp_config: {},
      }),
    ]);

    if (sessionRes.error || !sessionRes.data || settingsRes.error) {
      const detail =
        sessionRes.error?.message ??
        settingsRes.error?.message ??
        "Unknown error";
      const rollbackErrors = await rollbackOnboarding(
        supabaseAdmin,
        createdAuthUserId,
        createdSchoolId
      );
      return NextResponse.json(
        {
          error: `Step C (Session & settings setup) failed and was rolled back: ${detail}`,
          ...(rollbackErrors.length > 0 ? { rollbackErrors } : {}),
        },
        { status: 500 }
      );
    }

    // Step D: Insert user_profiles (role: 'school_admin', school_id).
    const { data: profileRow, error: profileError } = await supabaseAdmin
      .from("user_profiles")
      .insert({
        id: createdAuthUserId,
        school_id: createdSchoolId,
        full_name: input.adminName,
        email: input.adminEmail,
        phone: input.phone ?? null,
        role: "school_admin",
        is_active: true,
      })
      .select("id, full_name, email, phone, is_active")
      .single();

    if (profileError || !profileRow) {
      const rollbackErrors = await rollbackOnboarding(
        supabaseAdmin,
        createdAuthUserId,
        createdSchoolId
      );
      return NextResponse.json(
        {
          error: `Step D (Admin profile creation) failed and was rolled back: ${
            profileError?.message ?? "Unknown error"
          }`,
          ...(rollbackErrors.length > 0 ? { rollbackErrors } : {}),
        },
        { status: 500 }
      );
    }

    // Step E: Insert audit_logs entry (never log adminPassword).
    const { error: auditError } = await supabaseAdmin
      .from("audit_logs")
      .insert({
        school_id: createdSchoolId,
        user_id: auth.user.id,
        action: "SCHOOL_ONBOARDED",
        entity_type: "school",
        details: {
          school_code: schoolRow.school_code,
          school_name: schoolRow.name,
          plan_type: schoolRow.plan_type,
          subscription_status: schoolRow.subscription_status,
          max_students: schoolRow.max_students,
          valid_until: schoolRow.valid_until,
          session_name: sessionRes.data.name,
          session_start_date: sessionRes.data.start_date,
          session_end_date: sessionRes.data.end_date,
          admin_user_id: createdAuthUserId,
          admin_name: profileRow.full_name,
          admin_email: profileRow.email,
        },
      });

    const today = getTodayDateString();
    const schoolItem = toSchoolDirectoryItem(
      schoolRow,
      {
        id: sessionRes.data.id,
        name: sessionRes.data.name,
        start_date: sessionRes.data.start_date,
        end_date: sessionRes.data.end_date,
        is_current: sessionRes.data.is_current,
      },
      {
        id: profileRow.id,
        full_name: profileRow.full_name,
        email: profileRow.email,
        phone: profileRow.phone,
        is_active: profileRow.is_active,
      },
      today
    );

    return NextResponse.json(
      {
        school: schoolItem,
        credentials: {
          schoolName: schoolItem.name,
          schoolCode: schoolItem.school_code,
          adminName: profileRow.full_name,
          adminEmail: profileRow.email,
          validUntil: schoolItem.valid_until,
        },
        ...(auditError
          ? {
              auditWarning: `School was onboarded, but writing the audit log failed: ${auditError.message}`,
            }
          : {}),
      },
      { status: 201 }
    );
  } catch (err) {
    const rollbackErrors = await rollbackOnboarding(
      supabaseAdmin,
      createdAuthUserId,
      createdSchoolId
    );
    const message =
      err instanceof Error ? err.message : "Unexpected onboarding error.";
    return NextResponse.json(
      {
        error: `Onboarding failed and was rolled back: ${message}`,
        ...(rollbackErrors.length > 0 ? { rollbackErrors } : {}),
      },
      { status: 500 }
    );
  }
}
