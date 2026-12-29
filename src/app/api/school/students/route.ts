import { NextResponse } from "next/server";
import {
  requireSchoolUser,
  resolvePrefetchedSession,
} from "@/lib/auth/require-school-user";
import { stripSensitiveStudentFieldsForClerk } from "@/lib/auth/rbac";
import { fetchAllPaged } from "@/lib/supabase/pagination";
import { isValidUuid } from "@/lib/super-admin/validation";
import {
  isMissingFieldValue,
  maskAadhaar,
  STUDENT_ID_FILTERS,
  type FamilyRecord,
  type StudentDirectoryItem,
  type StudentEnrollmentRecord,
  type StudentIdFilter,
  type StudentIdFilterCounts,
  type StudentRecord,
  type StudentsListResponse,
} from "@/types/students";

const PRIVATE_CACHE_HEADERS = {
  "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
};

// Minimal columns for filtering, status counts, sibling counts, and ID completeness counts
// (avoids transferring heavy JSONB extra_details, medical_notes, addresses, etc. across 1,000+ rows).
const STUDENT_FILTER_SCAN_COLUMNS =
  "id, family_id, admission_no, full_name, father_name, phone, status, scholar_no, apaar_id, pen_no, samagra_id, photo_url, bank_account_no, bank_ifsc";

// Exact display & export columns fetched ONLY for the paged slice (<= 50 or <= 200 rows).
const STUDENT_PAGED_DETAIL_COLUMNS =
  "id, school_id, family_id, admission_no, full_name, gender, dob, father_name, mother_name, phone, category, aadhaar_no, samagra_id, address, photo_url, admission_date, status, scholar_no, apaar_id, pen_no, family_samagra_id, caste, religion, bank_account_no, bank_ifsc, bank_name, transport_opted, transport_route";

interface StudentScanRow {
  id: string;
  family_id: string | null;
  admission_no: string;
  full_name: string;
  father_name: string;
  phone: string;
  status: string;
  scholar_no: string | null;
  apaar_id: string | null;
  pen_no: string | null;
  samagra_id: string | null;
  photo_url: string | null;
  bank_account_no: string | null;
  bank_ifsc: string | null;
}

function hasBankDetails(s: Pick<StudentScanRow, "bank_account_no" | "bank_ifsc">): boolean {
  return (
    !isMissingFieldValue(s.bank_account_no) && !isMissingFieldValue(s.bank_ifsc)
  );
}

function matchesIdFilter(s: StudentScanRow, filter: StudentIdFilter): boolean {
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
      return !hasBankDetails(s);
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
    Math.max(
      1,
      Number.parseInt(
        searchParams.get("limit") ?? searchParams.get("pageSize") ?? "50",
        10
      ) || 50
    )
  );
  const requestedSessionId = searchParams.get("sessionId");
  const schoolId = auth.school.id;

  // Zero extra DB hit for academic_sessions
  const sessionRes = resolvePrefetchedSession(
    auth.sessions,
    auth.activeSession,
    requestedSessionId
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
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
    const { data: classes } = await auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>();
    const empty: StudentsListResponse = {
      students: [],
      total: 0,
      page,
      pageSize,
      activeSessionId: null,
      activeSessionName: null,
      classes: classes ?? [],
      statusCounts: { all: 0, active: 0, tc_issued: 0, discontinued: 0 },
      idFilterCounts: emptyIdCounts,
    };
    return NextResponse.json(empty, {
      status: 200,
      headers: PRIVATE_CACHE_HEADERS,
    });
  }

  // Single parallel wave — lightweight scan for counts/filtering
  const [classesRes, enrollRes, allStudentsRes, familiesRes] = await Promise.all([
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>(),
    fetchAllPaged<
      Pick<
        StudentEnrollmentRecord,
        "id" | "student_id" | "class_id" | "roll_no"
      >
    >((from, to) =>
      auth.supabase
        .from("student_enrollments")
        .select("id, student_id, class_id, roll_no")
        .eq("school_id", schoolId)
        .eq("academic_session_id", activeSession.id)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllPaged<StudentScanRow>((from, to) =>
      auth.supabase
        .from("students")
        .select(STUDENT_FILTER_SCAN_COLUMNS)
        .eq("school_id", schoolId)
        .order("full_name", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    ),
    auth.supabase
      .from("families")
      .select("id, family_code")
      .eq("school_id", schoolId)
      .returns<Pick<FamilyRecord, "id" | "family_code">[]>(),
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
  if (allStudentsRes.error) {
    return NextResponse.json(
      { error: `Failed to load students: ${allStudentsRes.error.message}` },
      { status: 500 }
    );
  }

  const classes = classesRes.data ?? [];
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

  const sessionStudents: (StudentScanRow & { class_id: string })[] = [];
  const statusCounts = { all: 0, active: 0, tc_issued: 0, discontinued: 0 };

  for (const s of allStudentsRes.data ?? []) {
    const enrollment = enrollmentByStudent.get(s.id);
    if (!enrollment) continue;

    statusCounts.all += 1;
    if (s.status === "active") statusCounts.active += 1;
    else if (s.status === "tc_issued") statusCounts.tc_issued += 1;
    else if (s.status === "discontinued") statusCounts.discontinued += 1;

    sessionStudents.push({ ...s, class_id: enrollment.class_id });
  }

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
    if (!hasBankDetails(item)) idFilterCounts.missing_bank += 1;
    if (isMissingFieldValue(item.photo_url)) idFilterCounts.missing_photo += 1;
  }

  const filtered =
    idFilter === "all"
      ? baseFiltered
      : baseFiltered.filter((item) => matchesIdFilter(item, idFilter));

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const pagedSlice = filtered.slice(start, start + pageSize);
  const pagedIds = pagedSlice.map((item) => item.id);

  // Fetch display/export columns ONLY for the paged slice (<= 50/200 rows)
  let detailById = new Map<string, Partial<StudentRecord>>();
  if (pagedIds.length > 0) {
    const { data: details, error: detailErr } = await auth.supabase
      .from("students")
      .select(STUDENT_PAGED_DETAIL_COLUMNS)
      .eq("school_id", schoolId)
      .in("id", pagedIds)
      .returns<Partial<StudentRecord>[]>();

    if (detailErr) {
      return NextResponse.json(
        { error: `Failed to load student details: ${detailErr.message}` },
        { status: 500 }
      );
    }
    detailById = new Map((details ?? []).map((d) => [d.id!, d]));
  }

  const isClerk = auth.profile.role === "clerk";
  const paged: StudentDirectoryItem[] = pagedSlice.map((scan) => {
    const detail = detailById.get(scan.id) ?? {};
    const enrollment = enrollmentByStudent.get(scan.id)!;
    const cls = classMap.get(enrollment.class_id);
    const aadhaarRaw = detail.aadhaar_no ?? null;

    const item: StudentDirectoryItem = {
      id: scan.id,
      school_id: schoolId,
      family_id: scan.family_id,
      admission_no: scan.admission_no,
      full_name: scan.full_name,
      gender: detail.gender ?? null,
      dob: detail.dob ?? null,
      father_name: scan.father_name,
      mother_name: detail.mother_name ?? null,
      phone: scan.phone,
      alt_phone: null,
      category: detail.category ?? null,
      samagra_id: scan.samagra_id,
      address: detail.address ?? null,
      photo_url: scan.photo_url,
      admission_date: detail.admission_date ?? "",
      status: scan.status,
      created_at: "",
      updated_at: "",
      scholar_no: scan.scholar_no,
      apaar_id: scan.apaar_id,
      pen_no: scan.pen_no,
      family_samagra_id: detail.family_samagra_id ?? null,
      name_as_per_aadhaar: null,
      caste: detail.caste ?? null,
      religion: detail.religion ?? null,
      nationality: null,
      blood_group: null,
      house: null,
      previous_school: null,
      prev_school_contact: null,
      bank_account_holder: null,
      bank_account_no: detail.bank_account_no ?? null,
      bank_ifsc: detail.bank_ifsc ?? null,
      bank_name: detail.bank_name ?? null,
      concession_percent: null,
      transport_opted: detail.transport_opted ?? null,
      transport_route: detail.transport_route ?? null,
      medical_notes: null,
      extra_details: null,
      aadhaar_masked: maskAadhaar(aadhaarRaw),
      has_aadhaar: !isMissingFieldValue(aadhaarRaw),
      has_bank: hasBankDetails(scan),
      class_id: enrollment.class_id,
      class_name: cls?.name ?? null,
      class_section: cls?.section ?? null,
      roll_no: enrollment.roll_no,
      enrollment_id: enrollment.id,
      family_code: scan.family_id
        ? familyCodeMap.get(scan.family_id) ?? null
        : null,
      sibling_count: scan.family_id ? siblingCountMap.get(scan.family_id) ?? 1 : 0,
    };

    return isClerk
      ? ({
          ...stripSensitiveStudentFieldsForClerk(item),
          aadhaar_masked: null,
          has_aadhaar: false,
          has_bank: false,
        } as unknown as StudentDirectoryItem)
      : item;
  });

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

  return NextResponse.json(response, {
    status: 200,
    headers: PRIVATE_CACHE_HEADERS,
  });
}
