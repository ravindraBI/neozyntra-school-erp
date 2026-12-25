import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import {
  escapeLike,
  validateSubjectPatch,
} from "@/lib/school/academics-validation";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { SubjectRecord } from "@/types/academics";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid subject ID." }, { status: 400 });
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

  const validation = validateSubjectPatch(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const { data: existing, error: fetchError } = await auth.supabase
    .from("subjects")
    .select(
      "id, school_id, name, code, has_practical, is_active, include_in_total, include_in_percentage, include_in_result, created_at"
    )
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<SubjectRecord>();

  if (fetchError) {
    return NextResponse.json(
      { error: `Failed to verify subject: ${fetchError.message}` },
      { status: 500 }
    );
  }
  if (!existing) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  if (
    validation.data.name &&
    validation.data.name.toLowerCase() !== existing.name.toLowerCase()
  ) {
    const { data: dupName } = await auth.supabase
      .from("subjects")
      .select("id")
      .eq("school_id", schoolId)
      .ilike("name", escapeLike(validation.data.name))
      .neq("id", id)
      .maybeSingle();

    if (dupName) {
      return NextResponse.json(
        { error: `Subject "${validation.data.name}" already exists.` },
        { status: 409 }
      );
    }
  }

  if (
    validation.data.code &&
    validation.data.code.toLowerCase() !== (existing.code ?? "").toLowerCase()
  ) {
    const { data: dupCode } = await auth.supabase
      .from("subjects")
      .select("id")
      .eq("school_id", schoolId)
      .ilike("code", escapeLike(validation.data.code))
      .neq("id", id)
      .maybeSingle();

    if (dupCode) {
      return NextResponse.json(
        { error: `Subject code "${validation.data.code}" is already in use.` },
        { status: 409 }
      );
    }
  }

  const { data: updated, error: updateError } = await auth.supabase
    .from("subjects")
    .update(validation.data)
    .eq("id", id)
    .eq("school_id", schoolId)
    .select(
      "id, school_id, name, code, has_practical, is_active, include_in_total, include_in_percentage, include_in_result, created_at"
    )
    .single<SubjectRecord>();

  if (updateError || !updated) {
    return NextResponse.json(
      { error: `Failed to update subject: ${updateError?.message ?? "Unknown error"}` },
      { status: updateError?.code === "23505" ? 409 : 500 }
    );
  }

  return NextResponse.json({ subject: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid subject ID." }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const { count } = await auth.supabase
    .from("teacher_assignments")
    .select("id", { count: "exact", head: true })
    .eq("school_id", schoolId)
    .eq("subject_id", id);

  if ((count ?? 0) > 0) {
    return NextResponse.json(
      {
        error:
          "Cannot delete a subject assigned to teachers. Remove assignments or mark it inactive.",
      },
      { status: 409 }
    );
  }

  const { data: deleted, error: deleteError } = await auth.supabase
    .from("subjects")
    .delete()
    .eq("id", id)
    .eq("school_id", schoolId)
    .select("id")
    .maybeSingle();

  if (deleteError) {
    return NextResponse.json(
      {
        error:
          deleteError.code === "23503"
            ? "This subject is linked to existing records. Mark it inactive instead."
            : `Failed to delete subject: ${deleteError.message}`,
      },
      { status: deleteError.code === "23503" ? 409 : 500 }
    );
  }

  if (!deleted) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  return NextResponse.json({ success: true, id }, { status: 200 });
}
