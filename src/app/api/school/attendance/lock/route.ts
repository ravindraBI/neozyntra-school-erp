import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";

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

  if (!rawBody || typeof rawBody !== "object") {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }

  const body = rawBody as Record<string, unknown>;
  const attendanceDate = String(body.attendance_date ?? "").trim();
  const classIdRaw = body.class_id ? String(body.class_id).trim() : "";
  const sessionRaw = body.academic_session_id
    ? String(body.academic_session_id).trim()
    : null;
  const locked = Boolean(body.locked);

  if (!isValidIsoDate(attendanceDate)) {
    return NextResponse.json(
      { error: "attendance_date must be a valid YYYY-MM-DD date." },
      { status: 400 }
    );
  }
  if (classIdRaw && !isValidUuid(classIdRaw)) {
    return NextResponse.json(
      { error: "Invalid class_id." },
      { status: 400 }
    );
  }
  if (sessionRaw && !isValidUuid(sessionRaw)) {
    return NextResponse.json(
      { error: "Invalid academic_session_id." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    sessionRaw
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }

  let classLabel: string | null = null;
  if (classIdRaw) {
    const { data: cls } = await auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("id", classIdRaw)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string; name: string; section: string }>();
    if (!cls) {
      return NextResponse.json(
        { error: "Selected class does not belong to your school." },
        { status: 404 }
      );
    }
    classLabel = `${cls.name} - ${cls.section}`;
  }

  const nowIso = new Date().toISOString();
  let query = auth.supabase
    .from("student_attendance")
    .update({
      is_locked: locked,
      locked_by: locked ? auth.profile.id : null,
      locked_at: locked ? nowIso : null,
      updated_at: nowIso,
    })
    .eq("school_id", schoolId)
    .eq("academic_session_id", sessionRes.session.id)
    .eq("attendance_date", attendanceDate);

  if (classIdRaw) {
    query = query.eq("class_id", classIdRaw);
  }

  const { data: updatedRows, error: updateError } = await query
    .select("id")
    .returns<{ id: string }[]>();

  if (updateError) {
    return NextResponse.json(
      {
        error: `Failed to ${locked ? "lock" : "unlock"} attendance: ${updateError.message}`,
      },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: locked
      ? "STUDENT_ATTENDANCE_LOCKED"
      : "STUDENT_ATTENDANCE_UNLOCKED",
    entity_type: "student_attendance",
    details: {
      academic_session_id: sessionRes.session.id,
      attendance_date: attendanceDate,
      class_id: classIdRaw || null,
      class_label: classLabel ?? "All Classes",
      updated_count: updatedRows?.length ?? 0,
    },
  });

  return NextResponse.json(
    {
      updatedCount: updatedRows?.length ?? 0,
      isLocked: locked,
      lockedAt: locked ? nowIso : null,
      date: attendanceDate,
      classId: classIdRaw || null,
      ...(auditError ? { auditWarning: auditError.message } : {}),
    },
    { status: 200 }
  );
}
