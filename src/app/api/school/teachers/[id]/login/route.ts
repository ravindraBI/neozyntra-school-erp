import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { escapeLike } from "@/lib/school/academics-validation";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { TeacherRecord } from "@/types/academics";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isDuplicateAuthError(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes("already been registered") ||
    lower.includes("already registered") ||
    lower.includes("already exists") ||
    lower.includes("duplicate")
  );
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id: teacherId } = await context.params;
  if (!isValidUuid(teacherId)) {
    return NextResponse.json({ error: "Invalid teacher ID." }, { status: 400 });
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

  if (!rawBody || typeof rawBody !== "object") {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }

  const body = rawBody as Record<string, unknown>;
  const password = String(body.password ?? "");
  if (password.length < 8 || password.length > 128) {
    return NextResponse.json(
      { error: "Password must be between 8 and 128 characters." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const { data: teacher, error: teacherFetchError } = await auth.supabase
    .from("teachers")
    .select(
      "id, school_id, user_profile_id, emp_code, full_name, email, phone, designation, specialization, joining_date, is_active, created_at, updated_at"
    )
    .eq("id", teacherId)
    .eq("school_id", schoolId)
    .maybeSingle<TeacherRecord>();

  if (teacherFetchError) {
    return NextResponse.json(
      { error: `Failed to verify teacher: ${teacherFetchError.message}` },
      { status: 500 }
    );
  }
  if (!teacher) {
    return NextResponse.json({ error: "Teacher not found." }, { status: 404 });
  }

  const supabaseAdmin = createAdminClient();

  // Case 1: Existing app login -> Reset password
  if (teacher.user_profile_id) {
    const { data: profile, error: profileFetchErr } = await supabaseAdmin
      .from("user_profiles")
      .select("id, school_id, email, role")
      .eq("id", teacher.user_profile_id)
      .maybeSingle<{
        id: string;
        school_id: string | null;
        email: string;
        role: string;
      }>();

    if (profileFetchErr || !profile) {
      return NextResponse.json(
        { error: "Linked login profile could not be found." },
        { status: 404 }
      );
    }

    if (profile.role === "super_admin" || profile.school_id !== schoolId) {
      return NextResponse.json(
        { error: "Forbidden. Cannot reset credentials for this user." },
        { status: 403 }
      );
    }

    const { error: resetError } =
      await supabaseAdmin.auth.admin.updateUserById(profile.id, {
        password,
      });

    if (resetError) {
      return NextResponse.json(
        { error: `Failed to reset password: ${resetError.message}` },
        { status: 500 }
      );
    }

    const { error: auditError } = await supabaseAdmin
      .from("audit_logs")
      .insert({
        school_id: schoolId,
        user_id: auth.profile.id,
        action: "TEACHER_PASSWORD_RESET",
        entity_type: "teacher",
        details: {
          teacher_id: teacher.id,
          emp_code: teacher.emp_code,
          full_name: teacher.full_name,
          email: profile.email,
        },
      });

    return NextResponse.json(
      {
        mode: "reset",
        credentials: {
          schoolCode: auth.school.school_code,
          schoolName: auth.school.name,
          fullName: teacher.full_name,
          email: profile.email,
        },
        ...(auditError
          ? { auditWarning: `Password reset succeeded, but audit log failed: ${auditError.message}` }
          : {}),
      },
      { status: 200 }
    );
  }

  // Case 2: No login yet -> Provision new Supabase Auth account + user_profiles + link teacher
  const email = String(body.email ?? teacher.email ?? "")
    .trim()
    .toLowerCase();

  if (!email || !EMAIL_RE.test(email)) {
    return NextResponse.json(
      { error: "A valid email address is required to create an app login." },
      { status: 400 }
    );
  }

  const { data: existingProfile } = await supabaseAdmin
    .from("user_profiles")
    .select("id")
    .ilike("email", escapeLike(email))
    .maybeSingle();

  if (existingProfile) {
    return NextResponse.json(
      { error: `An account with email "${email}" already exists.` },
      { status: 409 }
    );
  }

  let createdAuthId: string | null = null;
  try {
    const { data: createdAuth, error: authCreateError } =
      await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: teacher.full_name,
          role: "teacher",
          school_code: auth.school.school_code,
        },
      });

    if (authCreateError || !createdAuth.user) {
      const msg = authCreateError?.message ?? "Failed to create Auth user.";
      return NextResponse.json(
        {
          error: isDuplicateAuthError(msg)
            ? `An authentication account with email "${email}" already exists.`
            : `Failed to create app login: ${msg}`,
        },
        { status: isDuplicateAuthError(msg) ? 409 : 500 }
      );
    }
    createdAuthId = createdAuth.user.id;

    const { error: profileError } = await supabaseAdmin
      .from("user_profiles")
      .insert({
        id: createdAuthId,
        school_id: schoolId,
        full_name: teacher.full_name,
        email,
        phone: teacher.phone,
        emp_code: teacher.emp_code,
        role: "teacher",
        is_active: teacher.is_active,
      });

    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(createdAuthId);
      return NextResponse.json(
        {
          error: `Failed to create login profile (rolled back): ${profileError.message}`,
        },
        { status: 500 }
      );
    }

    const { error: linkError } = await supabaseAdmin
      .from("teachers")
      .update({
        user_profile_id: createdAuthId,
        email,
        updated_at: new Date().toISOString(),
      })
      .eq("id", teacher.id)
      .eq("school_id", schoolId);

    if (linkError) {
      await supabaseAdmin.from("user_profiles").delete().eq("id", createdAuthId);
      await supabaseAdmin.auth.admin.deleteUser(createdAuthId);
      return NextResponse.json(
        {
          error: `Failed to link login to teacher (rolled back): ${linkError.message}`,
        },
        { status: 500 }
      );
    }

    const { error: auditError } = await supabaseAdmin
      .from("audit_logs")
      .insert({
        school_id: schoolId,
        user_id: auth.profile.id,
        action: "TEACHER_LOGIN_CREATED",
        entity_type: "teacher",
        details: {
          teacher_id: teacher.id,
          emp_code: teacher.emp_code,
          full_name: teacher.full_name,
          email,
        },
      });

    return NextResponse.json(
      {
        mode: "created",
        userProfileId: createdAuthId,
        credentials: {
          schoolCode: auth.school.school_code,
          schoolName: auth.school.name,
          fullName: teacher.full_name,
          email,
        },
        ...(auditError
          ? { auditWarning: `Login created, but audit log failed: ${auditError.message}` }
          : {}),
      },
      { status: 201 }
    );
  } catch (err) {
    if (createdAuthId) {
      await supabaseAdmin.from("user_profiles").delete().eq("id", createdAuthId);
      await supabaseAdmin.auth.admin.deleteUser(createdAuthId);
    }
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return NextResponse.json(
      { error: `Login provisioning failed and was rolled back: ${message}` },
      { status: 500 }
    );
  }
}
