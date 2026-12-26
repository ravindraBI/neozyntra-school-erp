import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import {
  compareRollNoThenName,
  computeAttendancePercentage,
} from "@/lib/attendance/format";
import {
  getMonthDateBounds,
  isValidYearMonth,
} from "@/lib/attendance/validation";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidUuid } from "@/lib/super-admin/validation";
import type {
  AttendanceRegisterResponse,
  AttendanceRegisterStudentRow,
  StudentAttendanceStatus,
} from "@/types/attendance";

const READ_ROLES = [
  "school_admin",
  "supervisor",
  "clerk",
  "teacher",
  "staff",
] as const;

export async function GET(request: Request) {
  const auth = await requireSchoolUser(READ_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const classId = (searchParams.get("classId") ?? "").trim();
  const monthParam = (searchParams.get("month") ?? "").trim();
  const month = monthParam || getTodayDateString().slice(0, 7);
  const schoolId = auth.school.id;

  if (!isValidUuid(classId)) {
    return NextResponse.json(
      { error: "A valid classId is required." },
      { status: 400 }
    );
  }
  if (!isValidYearMonth(month)) {
    return NextResponse.json(
      { error: "month must be a valid YYYY-MM string." },
      { status: 400 }
    );
  }

  const { startDate, endDate, daysInMonth } = getMonthDateBounds(month);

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

  const [enrollRes, attRes] = await Promise.all([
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
      .select("student_id, attendance_date, status")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("class_id", classId)
      .gte("attendance_date", startDate)
      .lte("attendance_date", endDate)
      .returns<
        {
          student_id: string;
          attendance_date: string;
          status: StudentAttendanceStatus;
        }[]
      >(),
  ]);

  if (enrollRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch enrollments: ${enrollRes.error.message}` },
      { status: 500 }
    );
  }
  if (attRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch monthly register: ${attRes.error.message}` },
      { status: 500 }
    );
  }

  const enrollments = enrollRes.data ?? [];
  if (enrollments.length === 0) {
    const empty: AttendanceRegisterResponse = {
      classItem: classRes.data,
      month,
      daysInMonth,
      activeSessionId: sessionId,
      activeSessionName: sessionRes.session.name,
      recordedDates: [],
      students: [],
    };
    return NextResponse.json(empty, { status: 200 });
  }

  const studentIds = enrollments.map((e) => e.student_id);
  const { data: studentRows, error: studentsErr } = await auth.supabase
    .from("students")
    .select("id, admission_no, full_name")
    .eq("school_id", schoolId)
    .eq("status", "active")
    .in("id", studentIds)
    .returns<{ id: string; admission_no: string; full_name: string }[]>();

  if (studentsErr) {
    return NextResponse.json(
      { error: `Failed to fetch students: ${studentsErr.message}` },
      { status: 500 }
    );
  }

  const rollMap = new Map(enrollments.map((e) => [e.student_id, e.roll_no]));
  const dateSet = new Set<string>();
  const recordMapByStudent = new Map<
    string,
    Record<string, StudentAttendanceStatus>
  >();

  for (const row of attRes.data ?? []) {
    dateSet.add(row.attendance_date);
    const map = recordMapByStudent.get(row.student_id) ?? {};
    map[row.attendance_date] = row.status;
    recordMapByStudent.set(row.student_id, map);
  }

  const students: AttendanceRegisterStudentRow[] = (studentRows ?? []).map((st) => {
    const records = recordMapByStudent.get(st.id) ?? {};
    let present = 0;
    let absent = 0;
    let late = 0;
    let half_day = 0;
    let leave = 0;

    for (const status of Object.values(records)) {
      if (status === "present") present += 1;
      else if (status === "absent") absent += 1;
      else if (status === "late") late += 1;
      else if (status === "half_day") half_day += 1;
      else if (status === "leave") leave += 1;
    }

    const marked_days = present + absent + late + half_day + leave;

    return {
      student_id: st.id,
      admission_no: st.admission_no,
      roll_no: rollMap.get(st.id) ?? null,
      full_name: st.full_name,
      records,
      present,
      absent,
      late,
      half_day,
      leave,
      marked_days,
      attendance_pct: computeAttendancePercentage({
        present,
        late,
        half_day,
        markedDays: marked_days,
      }),
    };
  });

  students.sort(compareRollNoThenName);

  const response: AttendanceRegisterResponse = {
    classItem: classRes.data,
    month,
    daysInMonth,
    activeSessionId: sessionId,
    activeSessionName: sessionRes.session.name,
    recordedDates: Array.from(dateSet).sort(),
    students,
  };

  return NextResponse.json(response, { status: 200 });
}
