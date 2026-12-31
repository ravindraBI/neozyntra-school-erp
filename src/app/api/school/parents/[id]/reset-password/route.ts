import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashPortalPassword } from "@/lib/auth/portal-session";
import { isValidUuid } from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid family ID." }, { status: 400 });
  }

  let body: Record<string, unknown> = {};
  try {
    const raw = await request.json();
    if (raw && typeof raw === "object") {
      body = raw as Record<string, unknown>;
    }
  } catch {
    // Empty body means reset to first-time setup state
  }

  const customPassword = String(body.new_password ?? "").trim();
  if (customPassword && customPassword.length < 6) {
    return NextResponse.json(
      { error: "Temporary password must be at least 6 characters." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const supabaseAdmin = createAdminClient();

  const updatePayload: {
    portal_password_hash: string | null;
    portal_pin_hash: null;
  } = {
    portal_password_hash: customPassword
      ? hashPortalPassword(customPassword)
      : null,
    portal_pin_hash: null,
  };

  const { data: updated, error } = await supabaseAdmin
    .from("families")
    .update(updatePayload)
    .eq("id", id)
    .eq("school_id", schoolId)
    .select("id, family_code, father_name")
    .maybeSingle<{ id: string; family_code: string; father_name: string }>();

  if (error) {
    return NextResponse.json(
      { error: `Failed to reset parent password: ${error.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json({ error: "Family not found." }, { status: 404 });
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "PARENT_PORTAL_PASSWORD_RESET",
    entity_type: "family",
    details: {
      family_id: updated.id,
      family_code: updated.family_code,
      mode: customPassword ? "temporary_password" : "cleared_for_self_setup",
    },
  });

  return NextResponse.json(
    {
      ok: true,
      message: customPassword
        ? `Temporary password set for ${updated.father_name} (${updated.family_code}).`
        : `Password reset for ${updated.father_name} (${updated.family_code}). Parent can now create a new password directly on /portal/login using their child's first name.`,
    },
    { status: 200 }
  );
}
