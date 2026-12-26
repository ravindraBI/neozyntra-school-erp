import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidUuid } from "@/lib/super-admin/validation";

const ALLOWED_ROLES = [
  "school_admin",
  "supervisor",
  "teacher",
  "staff",
] as const;

const VALID_STATUSES = ["pending", "confirmed", "completed", "cancelled"] as const;

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(ALLOWED_ROLES);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid PTM request ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (typeof body.status === "string") {
    const st = body.status.trim().toLowerCase();
    if (!(VALID_STATUSES as readonly string[]).includes(st)) {
      return NextResponse.json(
        { error: "Invalid status value." },
        { status: 400 }
      );
    }
    updates.status = st;
  }

  if (body.teacher_notes !== undefined) {
    updates.teacher_notes =
      String(body.teacher_notes ?? "").trim().slice(0, 1000) || null;
  }

  if (Object.keys(updates).length === 1) {
    return NextResponse.json(
      { error: "No valid fields to update." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;

  // Verify ownership for teachers
  if (auth.profile.role === "teacher") {
    const [teacherRes, bookingRes] = await Promise.all([
      auth.supabase
        .from("teachers")
        .select("id")
        .eq("school_id", schoolId)
        .eq("user_profile_id", auth.profile.id)
        .eq("is_active", true)
        .maybeSingle<{ id: string }>(),
      auth.supabase
        .from("parent_ptm_bookings")
        .select("id, teacher_id, student_id")
        .eq("id", id)
        .eq("school_id", schoolId)
        .maybeSingle<{ id: string; teacher_id: string | null; student_id: string }>(),
    ]);

    if (!bookingRes.data) {
      return NextResponse.json({ error: "PTM request not found." }, { status: 404 });
    }
    if (!teacherRes.data) {
      return NextResponse.json({ error: "Teacher profile not found." }, { status: 403 });
    }

    let allowed = bookingRes.data.teacher_id === teacherRes.data.id;
    if (!allowed && bookingRes.data.teacher_id === null && auth.activeSession) {
      const { data: en } = await auth.supabase
        .from("student_enrollments")
        .select("class_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", auth.activeSession.id)
        .eq("student_id", bookingRes.data.student_id)
        .maybeSingle<{ class_id: string }>();
      if (en?.class_id) {
        const { data: ct } = await auth.supabase
          .from("teacher_assignments")
          .select("id")
          .eq("school_id", schoolId)
          .eq("academic_session_id", auth.activeSession.id)
          .eq("class_id", en.class_id)
          .eq("teacher_id", teacherRes.data.id)
          .eq("is_class_teacher", true)
          .maybeSingle();
        allowed = Boolean(ct);
      }
    }

    if (!allowed) {
      return NextResponse.json(
        { error: "Forbidden: This PTM request is not assigned to you." },
        { status: 403 }
      );
    }

    if (bookingRes.data.teacher_id === null) {
      updates.teacher_id = teacherRes.data.id;
    }
  }

  const { data: updated, error } = await auth.supabase
    .from("parent_ptm_bookings")
    .update(updates)
    .eq("id", id)
    .eq("school_id", schoolId)
    .select("id, status, teacher_notes, teacher_id, updated_at")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to update PTM request: ${error.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json({ error: "PTM request not found." }, { status: 404 });
  }

  return NextResponse.json({ request: updated }, { status: 200 });
}
