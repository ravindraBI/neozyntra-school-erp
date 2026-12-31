import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateStaffAttendancePayload } from "@/lib/attendance/validation";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate } from "@/lib/super-admin/validation";
import type {
  StaffAttendanceGetResponse,
  StaffAttendanceRow,
  StaffAttendanceStatus,
  StaffAttendanceSummary,
} from "@/types/attendance";

const READ_ROLES = [
  "school_admin",
  "supervisor",
  "clerk",
  "staff",
  "teacher",
] as const;
const WRITE_ROLES = ["school_admin", "supervisor"] as const;

function computeStaffSummary(
  rows: { status: StaffAttendanceStatus | null }[]
): StaffAttendanceSummary {
  let present = 0;
  let absent = 0;
  let late = 0;
  let half_day = 0;
  let on_leave = 0;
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
      case "on_leave":
        on_leave += 1;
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
    on_leave,
    unmarked,
    isMarked: present + absent + late + half_day + on_leave > 0,
  };
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser(READ_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const dateParam = (searchParams.get("date") ?? "").trim();
  const attendanceDate = dateParam || getTodayDateString();
  const schoolId = auth.school.id;

  if (!isValidIsoDate(attendanceDate)) {
    return NextResponse.json(
      { error: "date must be a valid YYYY-MM-DD date." },
      { status: 400 }
    );
  }

  const [sessionRes, teachersRes, attRes, selfAttRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
    auth.supabase
      .from("teachers")
      .select("id, emp_code, full_name, designation, phone")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("full_name", { ascending: true })
      .returns<
        {
          id: string;
          emp_code: string | null;
          full_name: string;
          designation: string | null;
          phone: string | null;
        }[]
      >(),
    auth.supabase
      .from("staff_attendance")
      .select("id, teacher_id, status, check_in_time, remarks")
      .eq("school_id", schoolId)
      .eq("attendance_date", attendanceDate)
      .returns<
        {
          id: string;
          teacher_id: string;
          status: StaffAttendanceStatus;
          check_in_time: string | null;
          remarks: string | null;
        }[]
      >(),
    auth.supabase
      .from("teacher_self_attendance")
      .select(
        "teacher_id, check_in_at, check_out_at, check_in_distance_m, check_out_distance_m"
      )
      .eq("school_id", schoolId)
      .eq("attendance_date", attendanceDate)
      .returns<
        {
          teacher_id: string;
          check_in_at: string;
          check_out_at: string | null;
          check_in_distance_m: number;
          check_out_distance_m: number | null;
        }[]
      >(),
  ]);

  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  if (teachersRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch staff: ${teachersRes.error.message}` },
      { status: 500 }
    );
  }
  if (attRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch staff attendance: ${attRes.error.message}` },
      { status: 500 }
    );
  }

  const attByTeacher = new Map(
    (attRes.data ?? []).map((a) => [a.teacher_id, a])
  );
  const selfByTeacher = new Map(
    (selfAttRes.error ? [] : selfAttRes.data ?? []).map((s) => [s.teacher_id, s])
  );

  const staff: StaffAttendanceRow[] = (teachersRes.data ?? []).map((t) => {
    const existing = attByTeacher.get(t.id);
    const selfRow = selfByTeacher.get(t.id);
    return {
      attendance_id: existing?.id ?? null,
      teacher_id: t.id,
      emp_code: t.emp_code,
      full_name: t.full_name,
      designation: t.designation,
      phone: t.phone,
      status: existing?.status ?? null,
      check_in_time: existing?.check_in_time
        ? existing.check_in_time.slice(0, 5)
        : null,
      remarks: existing?.remarks ?? null,
      self_check_in_at: selfRow?.check_in_at ?? null,
      self_check_out_at: selfRow?.check_out_at ?? null,
      self_check_in_distance_m: selfRow?.check_in_distance_m ?? null,
      self_check_out_distance_m: selfRow?.check_out_distance_m ?? null,
    };
  });

  const response: StaffAttendanceGetResponse = {
    date: attendanceDate,
    activeSessionId: sessionRes.session?.id ?? null,
    activeSessionName: sessionRes.session?.name ?? null,
    staff,
    summary: computeStaffSummary(staff),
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

  const validation = validateStaffAttendancePayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;
  const requestedIds = input.records.map((r) => r.teacher_id);

  const [sessionRes, validTeachersRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, input.academic_session_id),
    auth.supabase
      .from("teachers")
      .select("id")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .in("id", requestedIds)
      .returns<{ id: string }[]>(),
  ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  if (validTeachersRes.error) {
    return NextResponse.json(
      { error: `Failed to verify staff records: ${validTeachersRes.error.message}` },
      { status: 500 }
    );
  }

  const validSet = new Set((validTeachersRes.data ?? []).map((t) => t.id));
  const invalidIds = requestedIds.filter((id) => !validSet.has(id));
  if (invalidIds.length > 0) {
    return NextResponse.json(
      {
        error: `${invalidIds.length} teacher/staff record(s) are not active members of your school.`,
      },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  const upsertRows = input.records.map((r) => ({
    school_id: schoolId,
    academic_session_id: sessionRes.session!.id,
    teacher_id: r.teacher_id,
    attendance_date: input.attendance_date,
    status: r.status,
    check_in_time: r.check_in_time,
    remarks: r.remarks,
    marked_by: auth.profile.id,
    updated_at: nowIso,
  }));

  const { data: savedRows, error: upsertError } = await auth.supabase
    .from("staff_attendance")
    .upsert(upsertRows, {
      onConflict: "school_id,teacher_id,attendance_date",
    })
    .select("id, teacher_id, status, check_in_time, remarks")
    .returns<
      {
        id: string;
        teacher_id: string;
        status: StaffAttendanceStatus;
        check_in_time: string | null;
        remarks: string | null;
      }[]
    >();

  if (upsertError) {
    return NextResponse.json(
      { error: `Failed to save staff attendance: ${upsertError.message}` },
      { status: 500 }
    );
  }

  const summary = computeStaffSummary(input.records);

  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "STAFF_ATTENDANCE_MARKED",
    entity_type: "staff_attendance",
    details: {
      academic_session_id: sessionRes.session.id,
      attendance_date: input.attendance_date,
      total: summary.total,
      present: summary.present,
      absent: summary.absent,
      late: summary.late,
      half_day: summary.half_day,
      on_leave: summary.on_leave,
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
