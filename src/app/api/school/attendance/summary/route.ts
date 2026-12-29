import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { fetchAllPaged } from "@/lib/supabase/pagination";
import { isValidIsoDate } from "@/lib/super-admin/validation";
import type {
  AttendanceSummaryResponse,
  ClassAttendanceSummaryItem,
  SchoolAbsenteeItem,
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
  const dateParam = (searchParams.get("date") ?? "").trim();
  const date = dateParam || getTodayDateString();
  const schoolId = auth.school.id;

  if (!isValidIsoDate(date)) {
    return NextResponse.json(
      { error: "date must be a valid YYYY-MM-DD date." },
      { status: 400 }
    );
  }

  const [sessionRes, classesRes, studentsRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>(),
    fetchAllPaged<{
      id: string;
      admission_no: string;
      full_name: string;
      father_name: string;
      phone: string;
    }>((from, to) =>
      auth.supabase
        .from("students")
        .select("id, admission_no, full_name, father_name, phone")
        .eq("school_id", schoolId)
        .eq("status", "active")
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);

  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  if (classesRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch classes: ${classesRes.error.message}` },
      { status: 500 }
    );
  }
  if (studentsRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch students: ${studentsRes.error.message}` },
      { status: 500 }
    );
  }

  const activeClasses = classesRes.data ?? [];
  const activeSession = sessionRes.session;
  if (!activeSession) {
    const empty: AttendanceSummaryResponse = {
      date,
      activeSessionId: null,
      activeSessionName: null,
      classes: [],
      absentees: [],
      totals: {
        totalClasses: activeClasses.length,
        classesMarked: 0,
        totalStudents: 0,
        markedCount: 0,
        presentCount: 0,
        absentCount: 0,
        lateCount: 0,
        halfDayCount: 0,
        leaveCount: 0,
      },
    };
    return NextResponse.json(empty, { status: 200 });
  }

  const [enrollRes, attRes] = await Promise.all([
    fetchAllPaged<{ student_id: string; class_id: string }>((from, to) =>
      auth.supabase
        .from("student_enrollments")
        .select("student_id, class_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", activeSession.id)
        .eq("enrollment_status", "active")
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllPaged<{
      id: string;
      class_id: string;
      student_id: string;
      status: StudentAttendanceStatus;
      whatsapp_notified_at: string | null;
      is_locked: boolean | null;
    }>((from, to) =>
      auth.supabase
        .from("student_attendance")
        .select("id, class_id, student_id, status, whatsapp_notified_at, is_locked")
        .eq("school_id", schoolId)
        .eq("academic_session_id", activeSession.id)
        .eq("attendance_date", date)
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);

  if (enrollRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch enrollments: ${enrollRes.error.message}` },
      { status: 500 }
    );
  }
  if (attRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch attendance summary: ${attRes.error.message}` },
      { status: 500 }
    );
  }

  const activeStudentMap = new Map(
    (studentsRes.data ?? []).map((s) => [s.id, s])
  );
  const classMap = new Map(activeClasses.map((c) => [c.id, c]));

  const totalByClass = new Map<string, number>();
  for (const e of enrollRes.data ?? []) {
    if (!activeStudentMap.has(e.student_id)) continue;
    totalByClass.set(e.class_id, (totalByClass.get(e.class_id) ?? 0) + 1);
  }

  const countsByClass = new Map<
    string,
    {
      marked: number;
      present: number;
      absent: number;
      late: number;
      half_day: number;
      leave: number;
      is_locked: boolean;
    }
  >();

  const absentees: SchoolAbsenteeItem[] = [];

  for (const row of attRes.data ?? []) {
    const st = activeStudentMap.get(row.student_id);
    if (!st) continue;
    const entry = countsByClass.get(row.class_id) ?? {
      marked: 0,
      present: 0,
      absent: 0,
      late: 0,
      half_day: 0,
      leave: 0,
      is_locked: false,
    };
    entry.marked += 1;
    if (row.is_locked) entry.is_locked = true;
    if (row.status === "present") entry.present += 1;
    else if (row.status === "absent") {
      entry.absent += 1;
      const cls = classMap.get(row.class_id);
      absentees.push({
        attendance_id: row.id,
        student_id: st.id,
        admission_no: st.admission_no,
        full_name: st.full_name,
        father_name: st.father_name,
        phone: st.phone,
        class_id: row.class_id,
        class_label: cls ? `${cls.name} - ${cls.section}` : "—",
        whatsapp_notified_at: row.whatsapp_notified_at,
      });
    } else if (row.status === "late") entry.late += 1;
    else if (row.status === "half_day") entry.half_day += 1;
    else if (row.status === "leave") entry.leave += 1;

    countsByClass.set(row.class_id, entry);
  }

  let classesMarked = 0;
  let totalStudents = 0;
  let markedCount = 0;
  let presentCount = 0;
  let absentCount = 0;
  let lateCount = 0;
  let halfDayCount = 0;
  let leaveCount = 0;

  const classes: ClassAttendanceSummaryItem[] = activeClasses.map((cls) => {
    const total = totalByClass.get(cls.id) ?? 0;
    const c = countsByClass.get(cls.id) ?? {
      marked: 0,
      present: 0,
      absent: 0,
      late: 0,
      half_day: 0,
      leave: 0,
      is_locked: false,
    };
    const isMarked = c.marked > 0;
    if (isMarked) classesMarked += 1;
    totalStudents += total;
    markedCount += c.marked;
    presentCount += c.present;
    absentCount += c.absent;
    lateCount += c.late;
    halfDayCount += c.half_day;
    leaveCount += c.leave;

    return {
      class_id: cls.id,
      name: cls.name,
      section: cls.section,
      total_students: total,
      marked_count: c.marked,
      present_count: c.present,
      absent_count: c.absent,
      late_count: c.late,
      half_day_count: c.half_day,
      leave_count: c.leave,
      is_marked: isMarked,
      is_locked: c.is_locked,
    };
  });

  absentees.sort((a, b) => {
    const c = a.class_label.localeCompare(b.class_label);
    return c !== 0 ? c : a.full_name.localeCompare(b.full_name);
  });

  const response: AttendanceSummaryResponse = {
    date,
    activeSessionId: activeSession.id,
    activeSessionName: activeSession.name,
    classes,
    absentees,
    totals: {
      totalClasses: activeClasses.length,
      classesMarked,
      totalStudents,
      markedCount,
      presentCount,
      absentCount,
      lateCount,
      halfDayCount,
      leaveCount,
    },
  };

  return NextResponse.json(response, { status: 200 });
}
