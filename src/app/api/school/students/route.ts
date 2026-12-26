import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { stripSensitiveStudentFieldsForClerk } from "@/lib/auth/rbac";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidUuid } from "@/lib/super-admin/validation";
import {
  isMissingFieldValue,
  maskAadhaar,
  MP_STUDENT_SELECT_COLUMNS,
  STUDENT_ID_FILTERS,
  type FamilyRecord,
  type StudentDirectoryItem,
  type StudentEnrollmentRecord,
  type StudentIdFilter,
  type StudentIdFilterCounts,
  type StudentRecord,
  type StudentsListResponse,
} from "@/types/students";

function hasBankDetails(s: StudentRecord): boolean {
  return (
    !isMissingFieldValue(s.bank_account_no) && !isMissingFieldValue(s.bank_ifsc)
  );
}

function matchesIdFilter(
  s: StudentDirectoryItem,
  filter: StudentIdFilter
): boolean {
  switch (filter) {
    case "missing_apaar":
      return isMissingFieldValue(s.apaar_id);
    case "missing_samagra":
      return isMissingFieldValue(s.samagra_id);
    case "missing_pen":
      return isMissingFieldValue(s.pen_no);
    case "missing_scholar":
      return isMissingFieldValue(s.scholar_no);
    case "missing_bank":
      return !s.has_bank;
    case "missing_photo":
      return isMissingFieldValue(s.photo_url);
    default:
      return true;
  }
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const classId = (searchParams.get("classId") ?? "").trim();
  const statusFilter = (searchParams.get("status") ?? "active")
    .trim()
    .toLowerCase();
  const idFilterRaw = (searchParams.get("idFilter") ?? "all")
    .trim()
    .toLowerCase();
  const idFilter: StudentIdFilter = (
    STUDENT_ID_FILTERS as readonly string[]
  ).includes(idFilterRaw)
    ? (idFilterRaw as StudentIdFilter)
    : "all";
  const page = Math.max(
    1,
    Number.parseInt(searchParams.get("page") ?? "1", 10) || 1
  );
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

  const emptyIdCounts: StudentIdFilterCounts = {
    all: 0,
    missing_apaar: 0,
    missing_samagra: 0,
    missing_pen: 0,
    missing_scholar: 0,
    missing_bank: 0,
    missing_photo: 0,
  };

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
      idFilterCounts: emptyIdCounts,
    };
    return NextResponse.json(empty, { status: 200 });
  }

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
      .select(MP_STUDENT_SELECT_COLUMNS)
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

  const siblingCountMap = new Map<string, number>();
  for (const s of allStudentsRes.data ?? []) {
    if (s.family_id) {
      siblingCountMap.set(
        s.family_id,
        (siblingCountMap.get(s.family_id) ?? 0) + 1
      );
    }
  }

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
    const { aadhaar_no, ...safeFields } = s;

    sessionStudents.push({
      ...safeFields,
      aadhaar_masked: maskAadhaar(aadhaar_no),
      has_aadhaar: !isMissingFieldValue(aadhaar_no),
      has_bank: hasBankDetails(s),
      class_id: enrollment.class_id,
      class_name: cls?.name ?? null,
      class_section: cls?.section ?? null,
      roll_no: enrollment.roll_no,
      enrollment_id: enrollment.id,
      family_code: s.family_id ? familyCodeMap.get(s.family_id) ?? null : null,
      sibling_count: s.family_id ? siblingCountMap.get(s.family_id) ?? 1 : 0,
    });
  }

  // First apply status, class, and search filters so ID completeness counts reflect the active slice
  const baseFiltered = sessionStudents.filter((item) => {
    if (statusFilter !== "all" && item.status !== statusFilter) {
      return false;
    }
    if (classId && classId !== "all") {
      if (!isValidUuid(classId) || item.class_id !== classId) {
        return false;
      }
    }
    if (search) {
      const haystack = [
        item.full_name,
        item.admission_no,
        item.scholar_no ?? "",
        item.apaar_id ?? "",
        item.pen_no ?? "",
        item.samagra_id ?? "",
        item.father_name,
        item.phone,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });

  const idFilterCounts: StudentIdFilterCounts = {
    all: baseFiltered.length,
    missing_apaar: 0,
    missing_samagra: 0,
    missing_pen: 0,
    missing_scholar: 0,
    missing_bank: 0,
    missing_photo: 0,
  };

  for (const item of baseFiltered) {
    if (isMissingFieldValue(item.apaar_id)) idFilterCounts.missing_apaar += 1;
    if (isMissingFieldValue(item.samagra_id)) idFilterCounts.missing_samagra += 1;
    if (isMissingFieldValue(item.pen_no)) idFilterCounts.missing_pen += 1;
    if (isMissingFieldValue(item.scholar_no)) idFilterCounts.missing_scholar += 1;
    if (!item.has_bank) idFilterCounts.missing_bank += 1;
    if (isMissingFieldValue(item.photo_url)) idFilterCounts.missing_photo += 1;
  }

  const filtered =
    idFilter === "all"
      ? baseFiltered
      : baseFiltered.filter((item) => matchesIdFilter(item, idFilter));

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const isClerk = auth.profile.role === "clerk";
  const paged = filtered.slice(start, start + pageSize).map((item) =>
    isClerk
      ? ({
          ...stripSensitiveStudentFieldsForClerk(item),
          aadhaar_masked: null,
          has_aadhaar: false,
          has_bank: false,
        } as unknown as StudentDirectoryItem)
      : item
  );

  const response: StudentsListResponse = {
    students: paged,
    total,
    page,
    pageSize,
    activeSessionId: activeSession.id,
    activeSessionName: activeSession.name,
    classes,
    statusCounts,
    idFilterCounts,
  };

  return NextResponse.json(response, { status: 200 });
}
