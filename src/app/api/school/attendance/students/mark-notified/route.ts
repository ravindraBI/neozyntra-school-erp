import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";

const ALLOWED_ROLES = ["school_admin", "supervisor", "teacher"] as const;

export async function POST(request: Request) {
  const auth = await requireSchoolUser(ALLOWED_ROLES);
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
  const schoolId = auth.school.id;
  const nowIso = new Date().toISOString();

  // Mode 1: Mark by explicit attendance row IDs
  if (Array.isArray(body.attendance_ids)) {
    const ids = Array.from(
      new Set(
        body.attendance_ids
          .map((v) => String(v ?? "").trim())
          .filter((v) => isValidUuid(v))
      )
    );
    if (ids.length === 0) {
      return NextResponse.json(
        { error: "Provide at least one valid attendance ID." },
        { status: 400 }
      );
    }

    const { data, error } = await auth.supabase
      .from("student_attendance")
      .update({ whatsapp_notified_at: nowIso, updated_at: nowIso })
      .eq("school_id", schoolId)
      .in("id", ids)
      .select("id")
      .returns<{ id: string }[]>();

    if (error) {
      return NextResponse.json(
        { error: `Failed to mark WhatsApp notified: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        updatedCount: data?.length ?? 0,
        notifiedAt: nowIso,
        attendanceIds: (data ?? []).map((r) => r.id),
      },
      { status: 200 }
    );
  }

  // Mode 2: Mark by (student_id, academic_session_id, attendance_date)
  const studentId = String(body.student_id ?? "").trim();
  const attendanceDate = String(body.attendance_date ?? "").trim();
  const sessionParam = body.academic_session_id
    ? String(body.academic_session_id).trim()
    : null;

  if (!isValidUuid(studentId)) {
    return NextResponse.json(
      { error: "Provide either attendance_ids or a valid student_id." },
      { status: 400 }
    );
  }
  if (!isValidIsoDate(attendanceDate)) {
    return NextResponse.json(
      { error: "attendance_date must be a valid YYYY-MM-DD date." },
      { status: 400 }
    );
  }

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    sessionParam
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }

  const { data, error } = await auth.supabase
    .from("student_attendance")
    .update({ whatsapp_notified_at: nowIso, updated_at: nowIso })
    .eq("school_id", schoolId)
    .eq("academic_session_id", sessionRes.session.id)
    .eq("student_id", studentId)
    .eq("attendance_date", attendanceDate)
    .select("id")
    .returns<{ id: string }[]>();

  if (error) {
    return NextResponse.json(
      { error: `Failed to mark WhatsApp notified: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      updatedCount: data?.length ?? 0,
      notifiedAt: nowIso,
      attendanceIds: (data ?? []).map((r) => r.id),
    },
    { status: 200 }
  );
}
