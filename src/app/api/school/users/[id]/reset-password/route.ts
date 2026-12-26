import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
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
  const password = String(body.password ?? "");
  if (password.length < 8 || password.length > 128) {
    return NextResponse.json(
      { error: "New password must be between 8 and 128 characters." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const supabaseAdmin = createAdminClient();

  const { data: target, error: fetchErr } = await supabaseAdmin
    .from("user_profiles")
    .select("id, school_id, full_name, email, role")
    .eq("id", id)
    .maybeSingle<{
      id: string;
      school_id: string | null;
      full_name: string;
      email: string;
      role: string;
    }>();

  if (fetchErr || !target || target.school_id !== schoolId || target.role === "super_admin") {
    return NextResponse.json({ error: "Staff user not found." }, { status: 404 });
  }

  const { error: resetErr } = await supabaseAdmin.auth.admin.updateUserById(
    target.id,
    { password }
  );

  if (resetErr) {
    return NextResponse.json(
      { error: `Failed to reset password: ${resetErr.message}` },
      { status: 500 }
    );
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "STAFF_PASSWORD_RESET",
    entity_type: "user_profile",
    details: {
      target_user_id: target.id,
      full_name: target.full_name,
      email: target.email,
      role: target.role,
    },
  });

  return NextResponse.json({ reset: true, email: target.email }, { status: 200 });
}
