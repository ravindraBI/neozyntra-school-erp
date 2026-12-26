import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import {
  CLERK_REDACTED_STUDENT_FIELDS,
  stripSensitiveStudentFieldsForClerk,
} from "@/lib/auth/rbac";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { validateStudentPatchPayload } from "@/lib/school/students-validation";
import { isValidUuid } from "@/lib/super-admin/validation";
import {
  maskAadhaar,
  MP_STUDENT_SELECT_COLUMNS,
  type FamilyRecord,
  type StudentDetailResponse,
  type StudentEnrollmentRecord,
  type StudentRecord,
  type StudentSiblingSummary,
} from "@/types/students";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const SENSITIVE_AUDIT_KEYS = new Set(["aadhaar_no", "bank_account_no"]);

export async function GET(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid student ID." }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const { searchParams } = new URL(request.url);

  const [studentRes, sessionRes, lastAttRes] = await Promise.all([
    auth.supabase
      .from("students")
      .select(MP_STUDENT_SELECT_COLUMNS)
      .eq("id", id)
      .eq("school_id", schoolId)
      .maybeSingle<StudentRecord>(),
    resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
    auth.supabase
      .from("student_attendance")
      .select("attendance_date")
      .eq("school_id", schoolId)
      .eq("student_id", id)
      .in("status", ["present", "half_day", "late"])
      .order("attendance_date", { ascending: false })
      .limit(1)
      .maybeSingle<{ attendance_date: string }>(),
  ]);

  if (studentRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch student: ${studentRes.error.message}` },
      { status: 500 }
    );
  }
  if (!studentRes.data) {
    return NextResponse.json({ error: "Student not found." }, { status: 404 });
  }

  const isAdmin = auth.profile.role === "school_admin";
  const isClerk = auth.profile.role === "clerk";
  const student = isClerk
    ? (stripSensitiveStudentFieldsForClerk(
        studentRes.data
      ) as unknown as StudentRecord)
    : isAdmin
      ? studentRes.data
      : ({
          ...studentRes.data,
          aadhaar_no: maskAadhaar(studentRes.data.aadhaar_no),
        } as StudentRecord);
  const session = sessionRes.session;

  let enrollment: StudentEnrollmentRecord | null = null;
  let family: FamilyRecord | null = null;
  const siblings: StudentSiblingSummary[] = [];

  if (session) {
    const { data: enrollRow } = await auth.supabase
      .from("student_enrollments")
      .select(
        "id, school_id, academic_session_id, student_id, class_id, roll_no, enrollment_status, created_at"
      )
      .eq("school_id", schoolId)
      .eq("academic_session_id", session.id)
      .eq("student_id", student.id)
      .maybeSingle<StudentEnrollmentRecord>();
    enrollment = enrollRow ?? null;
  }

  if (student.family_id) {
    const [famRes, sibRes] = await Promise.all([
      auth.supabase
        .from("families")
        .select(
          "id, school_id, family_code, father_name, mother_name, primary_phone, alt_phone, address, created_at"
        )
        .eq("id", student.family_id)
        .eq("school_id", schoolId)
        .maybeSingle<FamilyRecord>(),
      auth.supabase
        .from("students")
        .select("id, admission_no, full_name, status")
        .eq("school_id", schoolId)
        .eq("family_id", student.family_id)
        .neq("id", student.id)
        .returns<
          { id: string; admission_no: string; full_name: string; status: string }[]
        >(),
    ]);

    family = famRes.data ?? null;
    const siblingRows = sibRes.data ?? [];

    const enrollMap = new Map<string, { name: string; section: string }>();
    if (siblingRows.length > 0 && session) {
      const [sibEnrollRes, classesRes] = await Promise.all([
        auth.supabase
          .from("student_enrollments")
          .select("student_id, class_id")
          .eq("school_id", schoolId)
          .eq("academic_session_id", session.id)
          .in(
            "student_id",
            siblingRows.map((s) => s.id)
          )
          .returns<{ student_id: string; class_id: string }[]>(),
        auth.supabase
          .from("classes")
          .select("id, name, section")
          .eq("school_id", schoolId)
          .returns<{ id: string; name: string; section: string }[]>(),
      ]);

      const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
      for (const e of sibEnrollRes.data ?? []) {
        const cls = classMap.get(e.class_id);
        if (cls) {
          enrollMap.set(e.student_id, { name: cls.name, section: cls.section });
        }
      }
    }

    for (const s of siblingRows) {
      const cls = enrollMap.get(s.id);
      siblings.push({
        id: s.id,
        admission_no: s.admission_no,
        full_name: s.full_name,
        status: s.status,
        class_name: cls?.name ?? null,
        class_section: cls?.section ?? null,
      });
    }
  }

  const payload: StudentDetailResponse = {
    student,
    enrollment,
    family,
    siblings,
    activeSessionId: session?.id ?? null,
    activeSessionName: session?.name ?? null,
    lastAttendanceDate: lastAttRes.data?.attendance_date ?? null,
  };

  return NextResponse.json(payload, { status: 200 });
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "clerk"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid student ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const validation = validateStudentPatchPayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const { studentUpdates: rawStudentUpdates, enrollmentUpdates } =
    validation.data;
  // Clerks may edit general front-office student info but can NEVER overwrite sensitive restricted fields
  const studentUpdates = { ...rawStudentUpdates };
  if (auth.profile.role === "clerk") {
    for (const key of CLERK_REDACTED_STUDENT_FIELDS) {
      delete (studentUpdates as Record<string, unknown>)[key];
    }
  }
  const schoolId = auth.school.id;

  const { data: existing, error: fetchError } = await auth.supabase
    .from("students")
    .select(MP_STUDENT_SELECT_COLUMNS)
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<StudentRecord>();

  if (fetchError) {
    return NextResponse.json(
      { error: `Failed to verify student: ${fetchError.message}` },
      { status: 500 }
    );
  }
  if (!existing) {
    return NextResponse.json({ error: "Student not found." }, { status: 404 });
  }

  if (studentUpdates.status === "active" && existing.status !== "active") {
    const { count: activeCountRaw } = await auth.supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("status", "active");
    const activeCount = activeCountRaw ?? 0;
    if (activeCount >= auth.school.max_students) {
      return NextResponse.json(
        {
          error: `Student limit reached for your plan (${activeCount}/${auth.school.max_students}). Contact support to upgrade.`,
        },
        { status: 403 }
      );
    }
  }

  let updatedStudent: StudentRecord = existing;
  if (Object.keys(studentUpdates).length > 0) {
    const { data: sRow, error: sErr } = await auth.supabase
      .from("students")
      .update({
        ...studentUpdates,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("school_id", schoolId)
      .select(MP_STUDENT_SELECT_COLUMNS)
      .single<StudentRecord>();

    if (sErr || !sRow) {
      return NextResponse.json(
        {
          error: `Failed to update student: ${sErr?.message ?? "Unknown error"}`,
        },
        { status: 500 }
      );
    }
    updatedStudent = sRow;
  }

  let updatedEnrollment: StudentEnrollmentRecord | null = null;
  const needsEnrollmentSync =
    enrollmentUpdates.hasChanges || studentUpdates.status !== undefined;

  if (needsEnrollmentSync) {
    const sessionRes = await resolveSchoolSession(
      auth.supabase,
      schoolId,
      enrollmentUpdates.academic_session_id
    );
    if (sessionRes.error || !sessionRes.session) {
      return NextResponse.json(
        { error: sessionRes.error ?? "No active academic session found." },
        { status: 400 }
      );
    }
    const sessionId = sessionRes.session.id;

    if (enrollmentUpdates.class_id) {
      const { data: cls } = await auth.supabase
        .from("classes")
        .select("id")
        .eq("id", enrollmentUpdates.class_id)
        .eq("school_id", schoolId)
        .maybeSingle();
      if (!cls) {
        return NextResponse.json(
          { error: "Selected class does not belong to your school." },
          { status: 404 }
        );
      }
    }

    const { data: existingEnroll } = await auth.supabase
      .from("student_enrollments")
      .select(
        "id, school_id, academic_session_id, student_id, class_id, roll_no, enrollment_status, created_at"
      )
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("student_id", id)
      .maybeSingle<StudentEnrollmentRecord>();

    const nextEnrollStatus =
      studentUpdates.status ?? existingEnroll?.enrollment_status ?? "active";

    if (existingEnroll) {
      const { data: eRow, error: eErr } = await auth.supabase
        .from("student_enrollments")
        .update({
          ...(enrollmentUpdates.class_id
            ? { class_id: enrollmentUpdates.class_id }
            : {}),
          ...("roll_no" in enrollmentUpdates
            ? { roll_no: enrollmentUpdates.roll_no ?? null }
            : {}),
          enrollment_status: nextEnrollStatus,
        })
        .eq("id", existingEnroll.id)
        .eq("school_id", schoolId)
        .select(
          "id, school_id, academic_session_id, student_id, class_id, roll_no, enrollment_status, created_at"
        )
        .single<StudentEnrollmentRecord>();

      if (eErr) {
        return NextResponse.json(
          { error: `Failed to update enrollment: ${eErr.message}` },
          { status: 500 }
        );
      }
      updatedEnrollment = eRow;
    } else if (enrollmentUpdates.class_id) {
      const { data: eRow, error: eErr } = await auth.supabase
        .from("student_enrollments")
        .insert({
          school_id: schoolId,
          academic_session_id: sessionId,
          student_id: id,
          class_id: enrollmentUpdates.class_id,
          roll_no: enrollmentUpdates.roll_no ?? null,
          enrollment_status: nextEnrollStatus,
        })
        .select(
          "id, school_id, academic_session_id, student_id, class_id, roll_no, enrollment_status, created_at"
        )
        .single<StudentEnrollmentRecord>();

      if (eErr) {
        return NextResponse.json(
          { error: `Failed to create enrollment: ${eErr.message}` },
          { status: 500 }
        );
      }
      updatedEnrollment = eRow;
    }
  }

  const statusChanged =
    studentUpdates.status !== undefined &&
    studentUpdates.status !== existing.status;

  const supabaseAdmin = createAdminClient();
  const changedFields = [
    ...Object.keys(studentUpdates).map((k) =>
      SENSITIVE_AUDIT_KEYS.has(k) ? `${k}_updated` : k
    ),
    ...(enrollmentUpdates.class_id ? ["class_id"] : []),
    ...("roll_no" in enrollmentUpdates ? ["roll_no"] : []),
  ];

  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: statusChanged ? "STUDENT_STATUS_CHANGED" : "STUDENT_UPDATED",
    entity_type: "student",
    details: {
      student_id: id,
      admission_no: updatedStudent.admission_no,
      student_name: updatedStudent.full_name,
      changed_fields: changedFields,
      ...(statusChanged
        ? { previous_status: existing.status, new_status: updatedStudent.status }
        : {}),
    },
  });

  const safeResponseStudent =
    auth.profile.role === "clerk"
      ? (stripSensitiveStudentFieldsForClerk(
          updatedStudent
        ) as unknown as StudentRecord)
      : updatedStudent;

  return NextResponse.json(
    {
      student: safeResponseStudent,
      enrollment: updatedEnrollment,
      ...(auditError
        ? {
            auditWarning: `Student updated, but audit log failed: ${auditError.message}`,
          }
        : {}),
    },
    { status: 200 }
  );
}
