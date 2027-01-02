import { NextResponse } from "next/server";
import {
  requireSchoolUser,
  resolvePrefetchedSession,
} from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { compareRollNoThenName } from "@/lib/attendance/format";
import { computeActiveClassEnrollmentCounts } from "@/lib/school/reconcile";
import { fetchAllPaged } from "@/lib/supabase/pagination";
import { isValidIsoDate } from "@/lib/super-admin/validation";

const DEFAULT_SECTION_CAPACITY = 40;

export interface AbsentStudentOpItem {
  student_id: string;
  admission_no: string;
  roll_no: string | null;
  full_name: string;
  father_name: string;
  phone: string;
}

export interface AbsentClassGroup {
  class_id: string;
  class_label: string;
  students: AbsentStudentOpItem[];
}

export interface UnmarkedClassOpItem {
  class_id: string;
  class_label: string;
  enrolled_count: number;
  class_teacher_name: string | null;
  class_teacher_phone: string | null;
}

export interface BirthdayOpItem {
  id: string;
  type: "student";
  full_name: string;
  class_label: string | null;
  father_name: string;
  phone: string;
  dob: string;
  age: number | null;
}

export interface ClassCapacityOpItem {
  id: string;
  label: string;
  name: string;
  section: string;
  wing: string | null;
  enrolled: number;
  max_capacity: number;
  pct: number;
}

export interface DashboardOpsResponse {
  date: string;
  sessionId: string | null;
  sessionName: string | null;
  school: {
    name: string;
    address: string | null;
    phone: string | null;
    logo_url: string | null;
  };
  totalAbsent: number;
  absentGroups: AbsentClassGroup[];
  unmarkedClasses: UnmarkedClassOpItem[];
  todaysBirthdays: BirthdayOpItem[];
  staffDobSupported: boolean;
  classCapacity: ClassCapacityOpItem[];
}

function computeAge(dob: string, refDate: string): number | null {
  const dobYear = Number(dob.slice(0, 4));
  const refYear = Number(refDate.slice(0, 4));
  if (!Number.isFinite(dobYear) || !Number.isFinite(refYear)) return null;
  const age = refYear - dobYear;
  return age >= 0 && age <= 100 ? age : null;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = auth.school.id;
  const dateParam = (searchParams.get("date") ?? "").trim();
  const targetDate = isValidIsoDate(dateParam) ? dateParam : getTodayDateString();
  const targetMonthDay = targetDate.slice(5, 10); // MM-DD

  const activeSession = resolvePrefetchedSession(
    auth.sessions,
    auth.activeSession,
    searchParams.get("sessionId")
  ).session;

  // Single parallel wave — eliminates sequential Wave 1 -> Wave 2 waterfall.
  const [
    classesRes,
    settingsRes,
    enrollRes,
    studentsRes,
    attRes,
    ctAssignRes,
    teachersRes,
  ] = await Promise.all([
    auth.supabase
      .from("classes")
      .select("id, name, section, wing, display_order")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<
        {
          id: string;
          name: string;
          section: string;
          wing: string | null;
          display_order: number;
        }[]
      >(),
    auth.supabase
      .from("school_settings")
      .select("ui_preferences")
      .eq("school_id", schoolId)
      .maybeSingle<{ ui_preferences: Record<string, unknown> | null }>(),
    activeSession
      ? fetchAllPaged<{
          student_id: string;
          class_id: string;
          roll_no: string | null;
          enrollment_status: string | null;
        }>((from, to) =>
          auth.supabase
            .from("student_enrollments")
            .select("student_id, class_id, roll_no, enrollment_status")
            .eq("school_id", schoolId)
            .eq("academic_session_id", activeSession.id)
            .eq("enrollment_status", "active")
            .order("id", { ascending: true })
            .range(from, to)
        )
      : Promise.resolve({
          data: [] as {
            student_id: string;
            class_id: string;
            roll_no: string | null;
            enrollment_status: string | null;
          }[],
          error: null,
        }),
    activeSession
      ? fetchAllPaged<{
          id: string;
          admission_no: string;
          full_name: string;
          father_name: string;
          phone: string;
          dob: string | null;
          status: string;
        }>((from, to) =>
          auth.supabase
            .from("students")
            .select("id, admission_no, full_name, father_name, phone, dob, status")
            .eq("school_id", schoolId)
            .eq("status", "active")
            .order("id", { ascending: true })
            .range(from, to)
        )
      : Promise.resolve({
          data: [] as {
            id: string;
            admission_no: string;
            full_name: string;
            father_name: string;
            phone: string;
            dob: string | null;
            status: string;
          }[],
          error: null,
        }),
    activeSession
      ? fetchAllPaged<{ student_id: string; class_id: string; status: string }>(
          (from, to) =>
            auth.supabase
              .from("student_attendance")
              .select("student_id, class_id, status")
              .eq("school_id", schoolId)
              .eq("academic_session_id", activeSession.id)
              .eq("attendance_date", targetDate)
              .order("id", { ascending: true })
              .range(from, to)
        )
      : Promise.resolve({
          data: [] as { student_id: string; class_id: string; status: string }[],
          error: null,
        }),
    activeSession
      ? auth.supabase
          .from("teacher_assignments")
          .select("class_id, teacher_id")
          .eq("school_id", schoolId)
          .eq("academic_session_id", activeSession.id)
          .eq("is_class_teacher", true)
          .returns<{ class_id: string; teacher_id: string }[]>()
      : Promise.resolve({
          data: [] as { class_id: string; teacher_id: string }[],
        }),
    activeSession
      ? auth.supabase
          .from("teachers")
          .select("id, full_name, phone")
          .eq("school_id", schoolId)
          .eq("is_active", true)
          .returns<{ id: string; full_name: string; phone: string }[]>()
      : Promise.resolve({
          data: [] as { id: string; full_name: string; phone: string }[],
        }),
  ]);

  if (classesRes.error) {
    return NextResponse.json(
      { error: `Failed to load classes: ${classesRes.error.message}` },
      { status: 500 }
    );
  }
  if (enrollRes.error) {
    return NextResponse.json(
      { error: `Failed to load enrollments: ${enrollRes.error.message}` },
      { status: 500 }
    );
  }
  if (studentsRes.error) {
    return NextResponse.json(
      { error: `Failed to load students: ${studentsRes.error.message}` },
      { status: 500 }
    );
  }
  if (attRes.error) {
    return NextResponse.json(
      { error: `Failed to load attendance: ${attRes.error.message}` },
      { status: 500 }
    );
  }

  const classes = classesRes.data ?? [];
  const rawCap = Number(settingsRes.data?.ui_preferences?.defaultClassCapacity);
  const defaultCap =
    Number.isFinite(rawCap) && rawCap >= 10 && rawCap <= 200
      ? Math.round(rawCap)
      : DEFAULT_SECTION_CAPACITY;

  if (!activeSession) {
    const empty: DashboardOpsResponse = {
      date: targetDate,
      sessionId: null,
      sessionName: null,
      school: {
        name: auth.school.name,
        address: auth.school.address,
        phone: auth.school.phone,
        logo_url: auth.school.logo_url,
      },
      totalAbsent: 0,
      absentGroups: [],
      unmarkedClasses: [],
      todaysBirthdays: [],
      staffDobSupported: false,
      classCapacity: classes.map((c) => ({
        id: c.id,
        label: `${c.name} - ${c.section}`,
        name: c.name,
        section: c.section,
        wing: c.wing,
        enrolled: 0,
        max_capacity: defaultCap,
        pct: 0,
      })),
    };
    return NextResponse.json(empty, {
      status: 200,
      headers: {
        "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
      },
    });
  }

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
  const teacherMap = new Map((teachersRes.data ?? []).map((t) => [t.id, t]));

  const enrollByStudent = new Map<
    string,
    { class_id: string; roll_no: string | null }
  >();
  const { countByClass: enrolledCountByClass } =
    computeActiveClassEnrollmentCounts(studentsRes.data ?? [], enrollRes.data ?? []);

  for (const e of enrollRes.data ?? []) {
    if (!studentMap.has(e.student_id)) continue;
    enrollByStudent.set(e.student_id, {
      class_id: e.class_id,
      roll_no: e.roll_no,
    });
  }

  // Class teacher mapping per class
  const classTeacherByClass = new Map<
    string,
    { full_name: string; phone: string }
  >();
  for (const a of ctAssignRes.data ?? []) {
    if (classTeacherByClass.has(a.class_id)) continue;
    const t = teacherMap.get(a.teacher_id);
    if (t) classTeacherByClass.set(a.class_id, t);
  }

  // 1. Absent Today grouped by class + marked class IDs
  const markedClassIds = new Set<string>();
  const absentByClass = new Map<string, AbsentStudentOpItem[]>();
  let totalAbsent = 0;

  for (const a of attRes.data ?? []) {
    markedClassIds.add(a.class_id);
    if (a.status !== "absent") continue;
    const stu = studentMap.get(a.student_id);
    if (!stu) continue;
    totalAbsent += 1;
    const enr = enrollByStudent.get(a.student_id);
    const list = absentByClass.get(a.class_id) ?? [];
    list.push({
      student_id: stu.id,
      admission_no: stu.admission_no,
      roll_no: enr?.roll_no ?? null,
      full_name: stu.full_name,
      father_name: stu.father_name,
      phone: stu.phone,
    });
    absentByClass.set(a.class_id, list);
  }

  const absentGroups: AbsentClassGroup[] = [];
  for (const c of classes) {
    const list = absentByClass.get(c.id);
    if (!list || list.length === 0) continue;
    list.sort(compareRollNoThenName);
    absentGroups.push({
      class_id: c.id,
      class_label: `${c.name} - ${c.section}`,
      students: list,
    });
  }

  // 2. Unmarked classes today
  const unmarkedClasses: UnmarkedClassOpItem[] = classes
    .filter((c) => !markedClassIds.has(c.id))
    .map((c) => {
      const ct = classTeacherByClass.get(c.id);
      return {
        class_id: c.id,
        class_label: `${c.name} - ${c.section}`,
        enrolled_count: enrolledCountByClass.get(c.id) ?? 0,
        class_teacher_name: ct?.full_name ?? null,
        class_teacher_phone: ct?.phone ?? null,
      };
    });

  // 3. Today's Birthdays (students whose DOB month & day match today)
  const todaysBirthdays: BirthdayOpItem[] = [];
  for (const stu of studentsRes.data ?? []) {
    if (!stu.dob || stu.dob.length < 10) continue;
    if (stu.dob.slice(5, 10) !== targetMonthDay) continue;
    const enr = enrollByStudent.get(stu.id);
    const cls = enr ? classMap.get(enr.class_id) : undefined;
    todaysBirthdays.push({
      id: stu.id,
      type: "student",
      full_name: stu.full_name,
      class_label: cls ? `${cls.name} - ${cls.section}` : null,
      father_name: stu.father_name,
      phone: stu.phone,
      dob: stu.dob,
      age: computeAge(stu.dob, targetDate),
    });
  }
  todaysBirthdays.sort((a, b) => a.full_name.localeCompare(b.full_name));

  // 4. Class Capacity Heatmap
  const classCapacity: ClassCapacityOpItem[] = classes.map((c) => {
    const enrolled = enrolledCountByClass.get(c.id) ?? 0;
    const pct = defaultCap > 0 ? Math.round((enrolled / defaultCap) * 100) : 0;
    return {
      id: c.id,
      label: `${c.name} - ${c.section}`,
      name: c.name,
      section: c.section,
      wing: c.wing,
      enrolled,
      max_capacity: defaultCap,
      pct,
    };
  });

  const payload: DashboardOpsResponse = {
    date: targetDate,
    sessionId: activeSession.id,
    sessionName: activeSession.name,
    school: {
      name: auth.school.name,
      address: auth.school.address,
      phone: auth.school.phone,
      logo_url: auth.school.logo_url,
    },
    totalAbsent,
    absentGroups,
    unmarkedClasses,
    todaysBirthdays,
    staffDobSupported: false,
    classCapacity,
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
    },
  });
}
