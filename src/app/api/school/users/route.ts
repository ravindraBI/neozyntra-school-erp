import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { escapeLike } from "@/lib/school/academics-validation";
import { STAFF_CREATABLE_ROLES, type StaffCreatableRole } from "@/types/auth";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface StaffUserListItem {
  id: string;
  school_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  emp_code: string | null;
  designation: string | null;
  role: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

function isDuplicateAuthError(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes("already been registered") ||
    lower.includes("already registered") ||
    lower.includes("already exists") ||
    lower.includes("duplicate")
  );
}

export async function GET() {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const schoolId = auth.school.id;
  const supabaseAdmin = createAdminClient();

  const [usersRes, teachersCountRes, teachersWithLoginRes] = await Promise.all([
    supabaseAdmin
      .from("user_profiles")
      .select(
        "id, school_id, full_name, email, phone, emp_code, designation, role, is_active, created_at, updated_at"
      )
      .eq("school_id", schoolId)
      .neq("role", "super_admin")
      .neq("role", "teacher")
      .order("is_active", { ascending: false })
      .order("created_at", { ascending: true })
      .returns<StaffUserListItem[]>(),
    auth.supabase
      .from("teachers")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId),
    auth.supabase
      .from("teachers")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .not("user_profile_id", "is", null),
  ]);

  if (usersRes.error) {
    return NextResponse.json(
      { error: `Failed to load staff users: ${usersRes.error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      users: usersRes.data ?? [],
      teachersCount: teachersCountRes.count ?? 0,
      teachersWithLoginCount: teachersWithLoginRes.count ?? 0,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
      },
    }
  );
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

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
  const fullName = String(body.full_name ?? "").trim().slice(0, 120);
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const phone = String(body.phone ?? "").trim().slice(0, 20) || null;
  const designation = String(body.designation ?? "").trim().slice(0, 80) || null;
  const role = String(body.role ?? "").trim().toLowerCase();

  if (fullName.length < 2) {
    return NextResponse.json(
      { error: "Full name is required (min 2 characters)." },
      { status: 400 }
    );
  }
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json(
      { error: "A valid email address is required." },
      { status: 400 }
    );
  }
  if (password.length < 8 || password.length > 128) {
    return NextResponse.json(
      { error: "Temporary password must be between 8 and 128 characters." },
      { status: 400 }
    );
  }
  if (!STAFF_CREATABLE_ROLES.includes(role as StaffCreatableRole)) {
    return NextResponse.json(
      { error: "Role must be clerk, supervisor, or accountant." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const supabaseAdmin = createAdminClient();

  const { data: dupProfile } = await supabaseAdmin
    .from("user_profiles")
    .select("id")
    .ilike("email", escapeLike(email))
    .maybeSingle();

  if (dupProfile) {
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
          full_name: fullName,
          role,
          school_code: auth.school.school_code,
        },
      });

    if (authCreateError || !createdAuth.user) {
      const msg = authCreateError?.message ?? "Failed to create Auth account.";
      return NextResponse.json(
        {
          error: isDuplicateAuthError(msg)
            ? `An authentication account with email "${email}" already exists.`
            : `Failed to create staff user: ${msg}`,
        },
        { status: isDuplicateAuthError(msg) ? 409 : 500 }
      );
    }

    createdAuthId = createdAuth.user.id;

    const { data: profileRow, error: profileError } = await supabaseAdmin
      .from("user_profiles")
      .insert({
        id: createdAuthId,
        school_id: schoolId,
        full_name: fullName,
        email,
        phone,
        designation,
        role,
        is_active: true,
        permissions: {},
      })
      .select(
        "id, school_id, full_name, email, phone, emp_code, designation, role, is_active, created_at, updated_at"
      )
      .single<StaffUserListItem>();

    if (profileError || !profileRow) {
      await supabaseAdmin.auth.admin.deleteUser(createdAuthId);
      return NextResponse.json(
        {
          error: `Failed to create staff profile (rolled back): ${
            profileError?.message ?? "Unknown error"
          }`,
        },
        { status: 500 }
      );
    }

    await supabaseAdmin.from("audit_logs").insert({
      school_id: schoolId,
      user_id: auth.profile.id,
      action: "STAFF_USER_CREATED",
      entity_type: "user_profile",
      details: {
        target_user_id: profileRow.id,
        full_name: profileRow.full_name,
        email: profileRow.email,
        role: profileRow.role,
        designation: profileRow.designation,
      },
    });

    return NextResponse.json({ user: profileRow }, { status: 201 });
  } catch (err) {
    if (createdAuthId) {
      await supabaseAdmin.from("user_profiles").delete().eq("id", createdAuthId);
      await supabaseAdmin.auth.admin.deleteUser(createdAuthId);
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Failed to create staff user: ${err.message}`
            : "Unexpected error creating staff user.",
      },
      { status: 500 }
    );
  }
}
