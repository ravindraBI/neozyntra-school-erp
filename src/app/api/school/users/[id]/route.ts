import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";
import { STAFF_EDITABLE_ROLES, type StaffEditableRole } from "@/types/auth";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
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
  const schoolId = auth.school.id;
  const supabaseAdmin = createAdminClient();

  const { data: existing, error: fetchErr } = await supabaseAdmin
    .from("user_profiles")
    .select(
      "id, school_id, full_name, email, phone, designation, role, is_active"
    )
    .eq("id", id)
    .maybeSingle<{
      id: string;
      school_id: string | null;
      full_name: string;
      email: string;
      phone: string | null;
      designation: string | null;
      role: string;
      is_active: boolean;
    }>();

  if (fetchErr) {
    return NextResponse.json(
      { error: `Failed to fetch user: ${fetchErr.message}` },
      { status: 500 }
    );
  }
  if (!existing || existing.school_id !== schoolId || existing.role === "super_admin") {
    return NextResponse.json({ error: "Staff user not found." }, { status: 404 });
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if ("full_name" in body) {
    const fullName = String(body.full_name ?? "").trim().slice(0, 120);
    if (fullName.length < 2) {
      return NextResponse.json(
        { error: "Full name must be at least 2 characters." },
        { status: 400 }
      );
    }
    updates.full_name = fullName;
  }

  if ("phone" in body) {
    updates.phone = String(body.phone ?? "").trim().slice(0, 20) || null;
  }

  if ("designation" in body) {
    updates.designation =
      String(body.designation ?? "").trim().slice(0, 80) || null;
  }

  if ("role" in body) {
    const nextRole = String(body.role ?? "").trim().toLowerCase();
    if (!STAFF_EDITABLE_ROLES.includes(nextRole as StaffEditableRole)) {
      return NextResponse.json(
        { error: "Role must be clerk, supervisor, accountant, or school_admin." },
        { status: 400 }
      );
    }
    if (existing.id === auth.profile.id && nextRole !== "school_admin") {
      return NextResponse.json(
        { error: "You cannot demote your own School Admin account." },
        { status: 400 }
      );
    }
    updates.role = nextRole;
  }

  let activeChanged = false;
  if ("is_active" in body) {
    const nextActive = Boolean(body.is_active);
    if (existing.id === auth.profile.id && !nextActive) {
      return NextResponse.json(
        { error: "You cannot deactivate your own account." },
        { status: 400 }
      );
    }
    activeChanged = nextActive !== existing.is_active;
    updates.is_active = nextActive;
  }

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from("user_profiles")
    .update(updates)
    .eq("id", id)
    .eq("school_id", schoolId)
    .select(
      "id, school_id, full_name, email, phone, emp_code, designation, role, is_active, created_at, updated_at"
    )
    .single();

  if (updateErr || !updated) {
    return NextResponse.json(
      { error: `Failed to update user: ${updateErr?.message ?? "Unknown error"}` },
      { status: 500 }
    );
  }

  const action = activeChanged
    ? updated.is_active
      ? "STAFF_USER_ACTIVATED"
      : "STAFF_USER_DEACTIVATED"
    : "STAFF_USER_UPDATED";

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action,
    entity_type: "user_profile",
    details: {
      target_user_id: id,
      email: existing.email,
      previous_role: existing.role,
      new_role: updated.role,
      is_active: updated.is_active,
      changed_fields: Object.keys(updates).filter((k) => k !== "updated_at"),
    },
  });

  return NextResponse.json({ user: updated }, { status: 200 });
}
