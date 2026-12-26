import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { compareRollNoThenName } from "@/lib/attendance/format";
import { validateStudentAttendancePayload } from "@/lib/attendance/validation";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import type {
  AttendanceHolidayInfo,
  StudentAttendanceGetResponse,
  StudentAttendanceRow,
  StudentAttendanceStatus,
  StudentAttendanceSummary,
} from "@/types/attendance";

const READ_ROLES = [
  "school_admin",
  "supervisor",
  "clerk",
  "teacher",
  "staff",
] as const;
const WRITE_ROLES = ["school_admin", "supervisor", "teacher"] as const;

function computeStudentSummary(
  rows: { status: StudentAttendanceStatus | null }[]
): StudentAttendanceSummary {
  let present = 0;
  let absent = 0;
  let late = 0;
  let half_day = 0;
  let leave = 0;
  let unmarked = 0;

  for (const r of rows) {
    switch (r.status) {
      case "present":
        present += 1;
        break;
      case "absent":
        absent += 1;
        break;
      case "late":
        late += 1;
        break;
      case "half_day":
        half_day += 1;
        break;
      case "leave":
        leave += 1;
        break;
      default:
        unmarked += 1;
    }
  }

  return {
    total: rows.length,
    present,
    absent,
    late,
    half_day,
    leave,
    unmarked,
    isMarked: present + absent + late + half_day + leave > 0,
  };
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser(READ_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const classId = (searchParams.get("classId") ?? "").trim();
  const dateParam = (searchParams.get("date") ?? "").trim();
  const attendanceDate = dateParam || getTodayDateString();
  const schoolId = auth.school.id;

  if (!isValidUuid(classId)) {
    return NextResponse.json(
      { error: "A valid classId is required." },
      { status: 400 }
    );
  }
  if (!isValidIsoDate(attendanceDate)) {
    return NextResponse.json(
      { error: "date must be a valid YYYY-MM-DD date." },
      { status: 400 }
    );
  }

  const [sessionRes, classRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("id", classId)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string; name: string; section: string }>(),
  ]);

  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  if (!sessionRes.session) {
    return NextResponse.json(
      { error: "No active academic session found." },
      { status: 400 }
    );
  }
  if (classRes.error) {
    return NextResponse.json(
      { error: `Failed to verify class: ${classRes.error.message}` },
      { status: 500 }
    );
  }
  if (!classRes.data) {
    return NextResponse.json(
      { error: "Selected class does not belong to your school." },
      { status: 404 }
    );
  }

  const sessionId = sessionRes.session.id;

  const [enrollRes, attendanceRes, holidayRes] = await Promise.all([
    auth.supabase
      .from("student_enrollments")
      .select("student_id, roll_no")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("class_id", classId)
      .eq("enrollment_status", "active")
      .returns<{ student_id: string; roll_no: string | null }[]>(),
    auth.supabase
      .from("student_attendance")
      .select(
        "id, student_id, status, remarks, whatsapp_notified_at, is_locked, locked_by, locked_at"
      )
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("class_id", classId)
      .eq("attendance_date", attendanceDate)
      .returns<
        {
          id: string;
          student_id: string;
          status: StudentAttendanceStatus;
          remarks: string | null;
          whatsapp_notified_at: string | null;
          is_locked: boolean | null;
          locked_by: string | null;
          locked_at: string | null;
        }[]
      >(),
    auth.supabase
      .from("school_calendar")
      .select("id, title, start_date, end_date")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("event_type", "holiday")
      .lte("start_date", attendanceDate)
      .gte("end_date", attendanceDate)
      .limit(1)
      .maybeSingle<AttendanceHolidayInfo>(),
  ]);

  if (enrollRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch enrollments: ${enrollRes.error.message}` },
      { status: 500 }
    );
  }
  if (attendanceRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch attendance: ${attendanceRes.error.message}` },
      { status: 500 }
    );
  }

  const holiday: AttendanceHolidayInfo | null = holidayRes.data ?? null;
  const lockedRow = (attendanceRes.data ?? []).find((a) => a.is_locked);
  const isLocked = Boolean(lockedRow);
  const lockedAt = lockedRow?.locked_at ?? null;

  const enrollments = enrollRes.data ?? [];
  if (enrollments.length === 0) {
    const emptyResponse: StudentAttendanceGetResponse = {
      classItem: classRes.data,
      date: attendanceDate,
      activeSessionId: sessionId,
      activeSessionName: sessionRes.session.name,
      students: [],
      summary: computeStudentSummary([]),
      isLocked,
      lockedAt,
      holiday,
    };
    return NextResponse.json(emptyResponse, { status: 200 });
  }

  const studentIds = enrollments.map((e) => e.student_id);
  const { data: studentRows, error: studentsError } = await auth.supabase
    .from("students")
    .select("id, admission_no, scholar_no, full_name, father_name, phone, status")
    .eq("school_id", schoolId)
    .eq("status", "active")
    .in("id", studentIds)
    .returns<
      {
        id: string;
        admission_no: string;
        scholar_no: string | null;
        full_name: string;
        father_name: string;
        phone: string;
        status: string;
      }[]
    >();

  if (studentsError) {
    return NextResponse.json(
      { error: `Failed to fetch students: ${studentsError.message}` },
      { status: 500 }
    );
  }

  const rollByStudent = new Map(
    enrollments.map((e) => [e.student_id, e.roll_no])
  );
  const attByStudent = new Map(
    (attendanceRes.data ?? []).map((a) => [a.student_id, a])
  );

  const merged: StudentAttendanceRow[] = (studentRows ?? []).map((st) => {
    const existing = attByStudent.get(st.id);
    return {
      attendance_id: existing?.id ?? null,
      student_id: st.id,
      admission_no: st.admission_no,
      scholar_no: st.scholar_no,
      roll_no: rollByStudent.get(st.id) ?? null,
      full_name: st.full_name,
      father_name: st.father_name,
      phone: st.phone,
      status: existing?.status ?? null,
      remarks: existing?.remarks ?? null,
      whatsapp_notified_at: existing?.whatsapp_notified_at ?? null,
      is_locked: Boolean(existing?.is_locked),
      locked_by: existing?.locked_by ?? null,
      locked_at: existing?.locked_at ?? null,
    };
  });

  merged.sort(compareRollNoThenName);

  const response: StudentAttendanceGetResponse = {
    classItem: classRes.data,
    date: attendanceDate,
    activeSessionId: sessionId,
    activeSessionName: sessionRes.session.name,
    students: merged,
    summary: computeStudentSummary(merged),
    isLocked,
    lockedAt,
    holiday,
  };

  return NextResponse.json(response, { status: 200 });
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(WRITE_ROLES);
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

  const validation = validateStudentAttendancePayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;

  const [sessionRes, classRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, input.academic_session_id),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("id", input.class_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string; name: string; section: string }>(),
  ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  if (classRes.error) {
    return NextResponse.json(
      { error: `Failed to verify class: ${classRes.error.message}` },
      { status: 500 }
    );
  }
  if (!classRes.data) {
    return NextResponse.json(
      { error: "Selected class does not belong to your school." },
      { status: 404 }
    );
  }

  const sessionId = sessionRes.session.id;
  const requestedStudentIds = input.records.map((r) => r.student_id);

  // Check EOD lock + Holiday calendar guard in parallel with roster validation
  const [enrollRes, activeStudentsRes, lockCheckRes, holidayCheckRes] =
    await Promise.all([
      auth.supabase
        .from("student_enrollments")
        .select("student_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .eq("class_id", input.class_id)
        .eq("enrollment_status", "active")
        .in("student_id", requestedStudentIds)
        .returns<{ student_id: string }[]>(),
      auth.supabase
        .from("students")
        .select("id")
        .eq("school_id", schoolId)
        .eq("status", "active")
        .in("id", requestedStudentIds)
        .returns<{ id: string }[]>(),
      auth.supabase
        .from("student_attendance")
        .select("id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .eq("class_id", input.class_id)
        .eq("attendance_date", input.attendance_date)
        .eq("is_locked", true)
        .limit(1)
        .returns<{ id: string }[]>(),
      auth.supabase
        .from("school_calendar")
        .select("id, title, start_date, end_date")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .eq("event_type", "holiday")
        .lte("start_date", input.attendance_date)
        .gte("end_date", input.attendance_date)
        .limit(1)
        .maybeSingle<AttendanceHolidayInfo>(),
    ]);

  if ((lockCheckRes.data ?? []).length > 0 && auth.profile.role !== "school_admin") {
    return NextResponse.json(
      {
        error:
          "Attendance Frozen by Admin for this date. Contact School Admin to unlock.",
        code: "ATTENDANCE_LOCKED",
      },
      { status: 423 }
    );
  }

  const holiday = holidayCheckRes.data ?? null;
  if (
    holiday &&
    auth.profile.role !== "school_admin" &&
    !input.override_holiday
  ) {
    return NextResponse.json(
      {
        error: `This date is marked as a school holiday (${holiday.title}). Confirm holiday override to submit attendance.`,
        code: "HOLIDAY_DATE",
        holiday,
      },
      { status: 409 }
    );
  }

  if (enrollRes.error) {
    return NextResponse.json(
      { error: `Failed to verify enrollments: ${enrollRes.error.message}` },
      { status: 500 }
    );
  }
  if (activeStudentsRes.error) {
    return NextResponse.json(
      { error: `Failed to verify students: ${activeStudentsRes.error.message}` },
      { status: 500 }
    );
  }

  const enrolledSet = new Set((enrollRes.data ?? []).map((e) => e.student_id));
  const activeSet = new Set((activeStudentsRes.data ?? []).map((s) => s.id));
  const invalidIds = requestedStudentIds.filter(
    (id) => !enrolledSet.has(id) || !activeSet.has(id)
  );

  if (invalidIds.length > 0) {
    return NextResponse.json(
      {
        error: `${invalidIds.length} student(s) are not actively enrolled in ${classRes.data.name} - ${classRes.data.section} for this session.`,
      },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  // Omit whatsapp_notified_at so re-saving preserves existing notification timestamps.
  const upsertRows = input.records.map((r) => ({
    school_id: schoolId,
    academic_session_id: sessionId,
    class_id: input.class_id,
    student_id: r.student_id,
    attendance_date: input.attendance_date,
    status: r.status,
    remarks: r.remarks,
    marked_by: auth.profile.id,
    updated_at: nowIso,
  }));

  const { data: savedRows, error: upsertError } = await auth.supabase
    .from("student_attendance")
    .upsert(upsertRows, {
      onConflict: "school_id,academic_session_id,student_id,attendance_date",
    })
    .select("id, student_id, status, remarks, whatsapp_notified_at")
    .returns<
      {
        id: string;
        student_id: string;
        status: StudentAttendanceStatus;
        remarks: string | null;
        whatsapp_notified_at: string | null;
      }[]
    >();

  if (upsertError) {
    return NextResponse.json(
      { error: `Failed to save attendance: ${upsertError.message}` },
      { status: 500 }
    );
  }

  const summary = computeStudentSummary(input.records);

  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "STUDENT_ATTENDANCE_MARKED",
    entity_type: "student_attendance",
    details: {
      academic_session_id: sessionId,
      class_id: classRes.data.id,
      class_label: `${classRes.data.name} - ${classRes.data.section}`,
      attendance_date: input.attendance_date,
      total: summary.total,
      present: summary.present,
      absent: summary.absent,
      late: summary.late,
      half_day: summary.half_day,
      leave: summary.leave,
      ...(holiday ? { holiday_override: true, holiday_title: holiday.title } : {}),
    },
  });

  return NextResponse.json(
    {
      savedCount: savedRows?.length ?? input.records.length,
      records: savedRows ?? [],
      summary,
      ...(auditError ? { auditWarning: auditError.message } : {}),
    },
    { status: 200 }
  );
}
