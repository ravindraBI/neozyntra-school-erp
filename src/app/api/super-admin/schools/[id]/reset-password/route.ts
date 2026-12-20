import { NextResponse } from "next/server";
import { requireSuperAdminApi } from "@/lib/auth/require-super-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  isValidUuid,
  validateResetPasswordPayload,
} from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

interface TargetUserProfile {
  id: string;
  school_id: string | null;
  full_name: string;
  email: string;
  role: string;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireSuperAdminApi();
  if (!auth.authorized) {
    return auth.response;
  }

  const { id: schoolId } = await context.params;
  if (!isValidUuid(schoolId)) {
    return NextResponse.json(
      { error: "Invalid school ID format." },
      { status: 400 }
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

  const validation = validateResetPasswordPayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const { userId, newPassword } = validation.data;
  const supabaseAdmin = createAdminClient();

  const { data: targetUser, error: userFetchError } = await supabaseAdmin
    .from("user_profiles")
    .select("id, school_id, full_name, email, role")
    .eq("id", userId)
    .maybeSingle<TargetUserProfile>();

  if (userFetchError) {
    return NextResponse.json(
      { error: `Failed to verify target user: ${userFetchError.message}` },
      { status: 500 }
    );
  }

  if (!targetUser) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  if (targetUser.role === "super_admin") {
    return NextResponse.json(
      { error: "Forbidden. Cannot reset a Super Admin password from this endpoint." },
      { status: 403 }
    );
  }

  if (targetUser.school_id !== schoolId) {
    return NextResponse.json(
      { error: "Forbidden. This user does not belong to the specified school." },
      { status: 403 }
    );
  }

  const { error: resetError } =
    await supabaseAdmin.auth.admin.updateUserById(userId, {
      password: newPassword,
    });

  if (resetError) {
    return NextResponse.json(
      { error: `Failed to reset password: ${resetError.message}` },
      { status: 500 }
    );
  }

  // Never log the new password value in audit logs.
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.user.id,
    action: "USER_PASSWORD_RESET",
    entity_type: "user_profile",
    details: {
      target_user_id: targetUser.id,
      target_name: targetUser.full_name,
      target_email: targetUser.email,
      target_role: targetUser.role,
    },
  });

  return NextResponse.json(
    {
      success: true,
      userId: targetUser.id,
      email: targetUser.email,
      ...(auditError
        ? {
            auditWarning: `Password reset succeeded, but writing the audit log failed: ${auditError.message}`,
          }
        : {}),
    },
    { status: 200 }
  );
}
