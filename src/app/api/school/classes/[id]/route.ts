import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import {
  escapeLike,
  validateClassPatch,
} from "@/lib/school/academics-validation";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { ClassRecord } from "@/types/academics";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid class ID." }, { status: 400 });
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

  const validation = validateClassPatch(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const { data: existing, error: fetchError } = await auth.supabase
    .from("classes")
    .select(
      "id, school_id, name, section, wing, room_no, display_order, is_active, created_at"
    )
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<ClassRecord>();

  if (fetchError) {
    return NextResponse.json(
      { error: `Failed to verify class: ${fetchError.message}` },
      { status: 500 }
    );
  }
  if (!existing) {
    return NextResponse.json({ error: "Class not found." }, { status: 404 });
  }

  const nextName = validation.data.name ?? existing.name;
  const nextSection = validation.data.section ?? existing.section;
  if (
    nextName.toLowerCase() !== existing.name.toLowerCase() ||
    nextSection.toLowerCase() !== existing.section.toLowerCase()
  ) {
    const { data: dup } = await auth.supabase
      .from("classes")
      .select("id")
      .eq("school_id", schoolId)
      .ilike("name", escapeLike(nextName))
      .ilike("section", escapeLike(nextSection))
      .neq("id", id)
      .maybeSingle();

    if (dup) {
      return NextResponse.json(
        { error: `Class "${nextName} - ${nextSection}" already exists.` },
        { status: 409 }
      );
    }
  }

  const { data: updated, error: updateError } = await auth.supabase
    .from("classes")
    .update(validation.data)
    .eq("id", id)
    .eq("school_id", schoolId)
    .select(
      "id, school_id, name, section, wing, room_no, display_order, is_active, created_at"
    )
    .single<ClassRecord>();

  if (updateError || !updated) {
    return NextResponse.json(
      { error: `Failed to update class: ${updateError?.message ?? "Unknown error"}` },
      { status: updateError?.code === "23505" ? 409 : 500 }
    );
  }

  return NextResponse.json({ classItem: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid class ID." }, { status: 400 });
  }

  const schoolId = auth.school.id;

  const [enrollRes, assignRes] = await Promise.all([
    auth.supabase
      .from("student_enrollments")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("class_id", id),
    auth.supabase
      .from("teacher_assignments")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("class_id", id),
  ]);

  if ((enrollRes.count ?? 0) > 0) {
    return NextResponse.json(
      {
        error:
          "Cannot delete a class with enrolled students. Mark it inactive instead.",
      },
      { status: 409 }
    );
  }

  if ((assignRes.count ?? 0) > 0) {
    return NextResponse.json(
      {
        error:
          "Cannot delete a class with active teacher assignments. Remove assignments or mark it inactive.",
      },
      { status: 409 }
    );
  }

  const { data: deleted, error: deleteError } = await auth.supabase
    .from("classes")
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
            ? "This class is linked to existing records. Mark it inactive instead."
            : `Failed to delete class: ${deleteError.message}`,
      },
      { status: deleteError.code === "23503" ? 409 : 500 }
    );
  }

  if (!deleted) {
    return NextResponse.json({ error: "Class not found." }, { status: 404 });
  }

  return NextResponse.json({ success: true, id }, { status: 200 });
}
