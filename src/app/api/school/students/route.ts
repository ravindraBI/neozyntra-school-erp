import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidUuid } from "@/lib/super-admin/validation";
import type {
  FamilyRecord,
  StudentDirectoryItem,
  StudentEnrollmentRecord,
  StudentRecord,
  StudentsListResponse,
} from "@/types/students";

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const classId = (searchParams.get("classId") ?? "").trim();
  const statusFilter = (searchParams.get("status") ?? "active").trim().toLowerCase();
  const includeFull = searchParams.get("full") === "true";
  const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(
    200,
    Math.max(1, Number.parseInt(searchParams.get("pageSize") ?? "50", 10) || 50)
  );
  const requestedSessionId = searchParams.get("sessionId");
  const schoolId = auth.school.id;

  const [sessionRes, classesRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, requestedSessionId),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>(),
  ]);

  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  if (classesRes.error) {
    return NextResponse.json(
      { error: `Failed to load classes: ${classesRes.error.message}` },
      { status: 500 }
    );
  }

  const classes = classesRes.data ?? [];
  const activeSession = sessionRes.session;

  if (!activeSession) {
    const empty: StudentsListResponse = {
      students: [],
      total: 0,
      page,
      pageSize,
      activeSessionId: null,
      activeSessionName: null,
      classes,
      statusCounts: { all: 0, active: 0, tc_issued: 0, discontinued: 0 },
    };
    return NextResponse.json(empty, { status: 200 });
  }

  const studentSelect = includeFull
    ? "id, school_id, family_id, admission_no, full_name, gender, dob, father_name, mother_name, phone, alt_phone, category, aadhaar_no, samagra_id, address, photo_url, admission_date, status, created_at, updated_at"
    : "id, school_id, family_id, admission_no, full_name, father_name, phone, status";

  const [enrollRes, allStudentsRes, familiesRes] = await Promise.all([
    auth.supabase
      .from("student_enrollments")
      .select("id, student_id, class_id, roll_no")
      .eq("school_id", schoolId)
      .eq("academic_session_id", activeSession.id)
      .returns<
        Pick<
          StudentEnrollmentRecord,
          "id" | "student_id" | "class_id" | "roll_no"
        >[]
      >(),
    auth.supabase
      .from("students")
      .select(studentSelect)
      .eq("school_id", schoolId)
      .order("full_name", { ascending: true })
      .returns<StudentRecord[]>(),
    auth.supabase
      .from("families")
      .select("id, family_code")
      .eq("school_id", schoolId)
      .returns<Pick<FamilyRecord, "id" | "family_code">[]>(),
  ]);

  if (enrollRes.error) {
    return NextResponse.json(
      { error: `Failed to load enrollments: ${enrollRes.error.message}` },
      { status: 500 }
    );
  }
  if (allStudentsRes.error) {
    return NextResponse.json(
      { error: `Failed to load students: ${allStudentsRes.error.message}` },
      { status: 500 }
    );
  }

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const familyCodeMap = new Map(
    (familiesRes.data ?? []).map((f) => [f.id, f.family_code])
  );
  const enrollmentByStudent = new Map(
    (enrollRes.data ?? []).map((e) => [e.student_id, e])
  );

  // Count siblings per family across the entire school.
  const siblingCountMap = new Map<string, number>();
  for (const s of allStudentsRes.data ?? []) {
    if (s.family_id) {
      siblingCountMap.set(
        s.family_id,
        (siblingCountMap.get(s.family_id) ?? 0) + 1
      );
    }
  }

  // Scope directory to students enrolled in the active session.
  const sessionStudents: StudentDirectoryItem[] = [];
  const statusCounts = { all: 0, active: 0, tc_issued: 0, discontinued: 0 };

  for (const s of allStudentsRes.data ?? []) {
    const enrollment = enrollmentByStudent.get(s.id);
    if (!enrollment) continue;

    statusCounts.all += 1;
    if (s.status === "active") statusCounts.active += 1;
    else if (s.status === "tc_issued") statusCounts.tc_issued += 1;
    else if (s.status === "discontinued") statusCounts.discontinued += 1;

    const cls = classMap.get(enrollment.class_id);
    sessionStudents.push({
      ...s,
      class_id: enrollment.class_id,
      class_name: cls?.name ?? null,
      class_section: cls?.section ?? null,
      roll_no: enrollment.roll_no,
      enrollment_id: enrollment.id,
      family_code: s.family_id ? familyCodeMap.get(s.family_id) ?? null : null,
      sibling_count: s.family_id ? siblingCountMap.get(s.family_id) ?? 1 : 0,
    });
  }

  // Apply filters
  const filtered = sessionStudents.filter((item) => {
    if (statusFilter !== "all" && item.status !== statusFilter) {
      return false;
    }
    if (classId && classId !== "all") {
      if (!isValidUuid(classId) || item.class_id !== classId) {
        return false;
      }
    }
    if (search) {
      const haystack = `${item.full_name} ${item.admission_no} ${item.father_name} ${item.phone}`.toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const paged = filtered.slice(start, start + pageSize);

  const response: StudentsListResponse = {
    students: paged,
    total,
    page,
    pageSize,
    activeSessionId: activeSession.id,
    activeSessionName: activeSession.name,
    classes,
    statusCounts,
  };

  return NextResponse.json(response, { status: 200 });
}
