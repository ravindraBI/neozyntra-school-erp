import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  escapeLike,
  validateTeacherPatch,
} from "@/lib/school/academics-validation";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { TeacherRecord } from "@/types/academics";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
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

  const validation = validateTeacherPatch(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const { data: existing, error: fetchError } = await auth.supabase
    .from("teachers")
    .select(
      "id, school_id, user_profile_id, emp_code, full_name, email, phone, designation, specialization, joining_date, is_active, created_at, updated_at"
    )
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<TeacherRecord>();

  if (fetchError) {
    return NextResponse.json(
      { error: `Failed to verify teacher: ${fetchError.message}` },
      { status: 500 }
    );
  }
  if (!existing) {
    return NextResponse.json({ error: "Teacher not found." }, { status: 404 });
  }

  if (
    validation.data.emp_code &&
    validation.data.emp_code.toLowerCase() !== existing.emp_code.toLowerCase()
  ) {
    const { data: dup } = await auth.supabase
      .from("teachers")
      .select("id")
      .eq("school_id", schoolId)
      .ilike("emp_code", escapeLike(validation.data.emp_code))
      .neq("id", id)
      .maybeSingle();

    if (dup) {
      return NextResponse.json(
        {
          error: `Employee code "${validation.data.emp_code}" is already in use.`,
        },
        { status: 409 }
      );
    }
  }

  const { data: updated, error: updateError } = await auth.supabase
    .from("teachers")
    .update({
      ...validation.data,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("school_id", schoolId)
    .select(
      "id, school_id, user_profile_id, emp_code, full_name, email, phone, designation, specialization, joining_date, is_active, created_at, updated_at"
    )
    .single<TeacherRecord>();

  if (updateError || !updated) {
    return NextResponse.json(
      { error: `Failed to update teacher: ${updateError?.message ?? "Unknown error"}` },
      { status: updateError?.code === "23505" ? 409 : 500 }
    );
  }

  // Keep linked user_profiles metadata in sync when present.
  if (updated.user_profile_id) {
    const syncUpdates: Record<string, unknown> = {};
    if (validation.data.full_name !== undefined) syncUpdates.full_name = updated.full_name;
    if (validation.data.phone !== undefined) syncUpdates.phone = updated.phone;
    if (validation.data.emp_code !== undefined) syncUpdates.emp_code = updated.emp_code;
    if (validation.data.is_active !== undefined) syncUpdates.is_active = updated.is_active;

    if (Object.keys(syncUpdates).length > 0) {
      const supabaseAdmin = createAdminClient();
      await supabaseAdmin
        .from("user_profiles")
        .update({ ...syncUpdates, updated_at: new Date().toISOString() })
        .eq("id", updated.user_profile_id)
        .eq("school_id", schoolId)
        .neq("role", "super_admin");
    }
  }

  return NextResponse.json({ teacher: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid teacher ID." }, { status: 400 });
  }

  const schoolId = auth.school.id;

  const { count } = await auth.supabase
    .from("teacher_assignments")
    .select("id", { count: "exact", head: true })
    .eq("school_id", schoolId)
    .eq("teacher_id", id);

  if ((count ?? 0) > 0) {
    return NextResponse.json(
      {
        error:
          "Cannot delete a teacher with active class/subject assignments. Remove assignments or mark the teacher inactive.",
      },
      { status: 409 }
    );
  }

  const { data: deleted, error: deleteError } = await auth.supabase
    .from("teachers")
    .delete()
    .eq("id", id)
    .eq("school_id", schoolId)
    .select("id, user_profile_id")
    .maybeSingle<{ id: string; user_profile_id: string | null }>();

  if (deleteError) {
    return NextResponse.json(
      {
        error:
          deleteError.code === "23503"
            ? "This teacher is referenced by existing records. Mark them inactive instead."
            : `Failed to delete teacher: ${deleteError.message}`,
      },
      { status: deleteError.code === "23503" ? 409 : 500 }
    );
  }

  if (!deleted) {
    return NextResponse.json({ error: "Teacher not found." }, { status: 404 });
  }

  if (deleted.user_profile_id) {
    const supabaseAdmin = createAdminClient();
    await supabaseAdmin
      .from("user_profiles")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("id", deleted.user_profile_id)
      .eq("school_id", schoolId)
      .neq("role", "super_admin");
  }

  return NextResponse.json({ success: true, id }, { status: 200 });
}
