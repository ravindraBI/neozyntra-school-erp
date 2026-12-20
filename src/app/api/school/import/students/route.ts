import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { normalizeIndianPhone } from "@/lib/school/academics-validation";
import {
  createFamilyRecord,
  getNextFamilySequence,
} from "@/lib/school/families";
import { isValidIsoDate } from "@/lib/super-admin/validation";
import type { BulkImportApiResult } from "@/types/academics";

const MAX_ROWS_PER_IMPORT = 1000;
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;

interface IncomingStudentRow {
  rowNumber?: number;
  admission_no?: string;
  full_name?: string;
  class_name?: string;
  section?: string;
  roll_no?: string;
  father_name?: string;
  mother_name?: string;
  phone?: string;
  gender?: string;
  dob?: string;
  category?: string;
  samagra_id?: string;
  address?: string;
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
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

  const body = (rawBody ?? {}) as {
    rows?: IncomingStudentRow[];
    fileName?: string;
    academic_session_id?: string;
  };

  if (!Array.isArray(body.rows) || body.rows.length === 0) {
    return NextResponse.json(
      { error: "Provide at least one student row to import." },
      { status: 400 }
    );
  }

  if (body.rows.length > MAX_ROWS_PER_IMPORT) {
    return NextResponse.json(
      { error: `Maximum ${MAX_ROWS_PER_IMPORT} rows allowed per import.` },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    body.academic_session_id
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      {
        error:
          sessionRes.error ??
          "Active academic session is required for student import.",
      },
      { status: 400 }
    );
  }
  const sessionId = sessionRes.session.id;

  // Preload classes, existing students, existing families, and enrollments for this school.
  const [classesRes, studentsRes, familiesRes, enrollRes, nextFamSeq] =
    await Promise.all([
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string; section: string }[]>(),
      auth.supabase
        .from("students")
        .select("id, admission_no, family_id, status")
        .eq("school_id", schoolId)
        .returns<
          {
            id: string;
            admission_no: string;
            family_id: string | null;
            status: string;
          }[]
        >(),
      auth.supabase
        .from("families")
        .select("id, primary_phone")
        .eq("school_id", schoolId)
        .returns<{ id: string; primary_phone: string }[]>(),
      auth.supabase
        .from("student_enrollments")
        .select("id, student_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .returns<{ id: string; student_id: string }[]>(),
      getNextFamilySequence(auth.supabase, schoolId),
    ]);

  if (classesRes.error) {
    return NextResponse.json(
      { error: `Failed to load classes: ${classesRes.error.message}` },
      { status: 500 }
    );
  }
  if (studentsRes.error) {
    return NextResponse.json(
      { error: `Failed to load existing students: ${studentsRes.error.message}` },
      { status: 500 }
    );
  }
  if (familiesRes.error) {
    return NextResponse.json(
      { error: `Failed to load families: ${familiesRes.error.message}` },
      { status: 500 }
    );
  }

  const classMap = new Map<string, string>();
  for (const cls of classesRes.data ?? []) {
    classMap.set(
      `${cls.name.trim().toLowerCase()}||${cls.section.trim().toLowerCase()}`,
      cls.id
    );
  }

  const studentByAdm = new Map<
    string,
    { id: string; family_id: string | null; status: string }
  >();
  let activeStudentCount = 0;
  for (const s of studentsRes.data ?? []) {
    studentByAdm.set(s.admission_no.trim().toUpperCase(), {
      id: s.id,
      family_id: s.family_id,
      status: s.status,
    });
    if (s.status === "active") activeStudentCount += 1;
  }

  const familyByPhone = new Map<string, string>();
  for (const f of familiesRes.data ?? []) {
    familyByPhone.set(normalizeIndianPhone(f.primary_phone), f.id);
  }

  const enrollmentByStudent = new Map<string, string>();
  for (const e of enrollRes.data ?? []) {
    enrollmentByStudent.set(e.student_id, e.id);
  }

  let famSeqCursor = nextFamSeq;
  let inserted = 0;
  let updated = 0;
  let failed = 0;
  const errors: BulkImportApiResult["errors"] = [];

  for (let i = 0; i < body.rows.length; i++) {
    const raw = body.rows[i] ?? {};
    const rowNumber = typeof raw.rowNumber === "number" ? raw.rowNumber : i + 2;
    const admission_no = String(raw.admission_no ?? "").trim().toUpperCase();
    const full_name = String(raw.full_name ?? "").trim();
    const class_name = String(raw.class_name ?? "").trim();
    const section = String(raw.section ?? "").trim().toUpperCase();
    const roll_no = String(raw.roll_no ?? "").trim() || null;
    const father_name = String(raw.father_name ?? "").trim();
    const mother_name = String(raw.mother_name ?? "").trim() || null;
    const phone = normalizeIndianPhone(String(raw.phone ?? ""));
    const gender = String(raw.gender ?? "").trim() || null;
    const dobRaw = String(raw.dob ?? "").trim();
    const category = String(raw.category ?? "").trim() || "General";
    const samagra_id = String(raw.samagra_id ?? "").trim() || null;
    const address = String(raw.address ?? "").trim() || null;

    const identifier = admission_no || full_name || `Row ${rowNumber}`;

    if (!admission_no || !full_name || !class_name || !section || !father_name) {
      failed += 1;
      errors.push({
        rowNumber,
        identifier,
        message:
          "Required fields missing (admission_no, full_name, class_name, section, father_name).",
      });
      continue;
    }

    if (!INDIAN_MOBILE_RE.test(phone)) {
      failed += 1;
      errors.push({
        rowNumber,
        identifier,
        message: "phone must be a valid 10-digit Indian mobile number.",
      });
      continue;
    }

    if (dobRaw && !isValidIsoDate(dobRaw)) {
      failed += 1;
      errors.push({
        rowNumber,
        identifier,
        message: "dob must be a valid YYYY-MM-DD date.",
      });
      continue;
    }

    const classKey = `${class_name.toLowerCase()}||${section.toLowerCase()}`;
    const classId = classMap.get(classKey);
    if (!classId) {
      failed += 1;
      errors.push({
        rowNumber,
        identifier,
        message: `Class "${class_name} - ${section}" does not exist. Create or import it in Classes first.`,
      });
      continue;
    }

    const existingStudent = studentByAdm.get(admission_no);

    // Enforce SaaS max_students limit BEFORE inserting any new active student.
    if (!existingStudent && activeStudentCount >= auth.school.max_students) {
      failed += 1;
      errors.push({
        rowNumber,
        identifier,
        message: `Student limit reached for your plan (${activeStudentCount}/${auth.school.max_students}). Contact support to upgrade.`,
      });
      continue;
    }

    // Auto-group or create family by normalized 10-digit phone.
    let familyId = familyByPhone.get(phone) ?? existingStudent?.family_id ?? null;
    if (!familyId) {
      const famRes = await createFamilyRecord(
        auth.supabase,
        schoolId,
        {
          father_name,
          mother_name,
          primary_phone: phone,
          alt_phone: null,
          address,
        },
        famSeqCursor
      );
      if (!famRes.family) {
        failed += 1;
        errors.push({
          rowNumber,
          identifier,
          message: `Family creation failed: ${famRes.error}`,
        });
        continue;
      }
      familyId = famRes.family.id;
      familyByPhone.set(phone, familyId);
      famSeqCursor += 1;
    }

    let studentId: string;
    if (existingStudent) {
      const { error: updErr } = await auth.supabase
        .from("students")
        .update({
          family_id: familyId,
          full_name,
          gender,
          dob: dobRaw || null,
          father_name,
          mother_name,
          phone,
          category,
          samagra_id,
          address,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingStudent.id)
        .eq("school_id", schoolId);

      if (updErr) {
        failed += 1;
        errors.push({ rowNumber, identifier, message: updErr.message });
        continue;
      }
      studentId = existingStudent.id;
      updated += 1;
    } else {
      const { data: insStudent, error: insErr } = await auth.supabase
        .from("students")
        .insert({
          school_id: schoolId,
          family_id: familyId,
          admission_no,
          full_name,
          gender,
          dob: dobRaw || null,
          father_name,
          mother_name,
          phone,
          category,
          samagra_id,
          address,
          status: "active",
        })
        .select("id")
        .single<{ id: string }>();

      if (insErr || !insStudent) {
        failed += 1;
        errors.push({
          rowNumber,
          identifier,
          message: insErr?.message ?? "Student insert failed.",
        });
        continue;
      }
      studentId = insStudent.id;
      studentByAdm.set(admission_no, {
        id: studentId,
        family_id: familyId,
        status: "active",
      });
      activeStudentCount += 1;
      inserted += 1;
    }

    // Upsert enrollment for the active academic session.
    const existingEnrollId = enrollmentByStudent.get(studentId);
    if (existingEnrollId) {
      const { error: eUpdErr } = await auth.supabase
        .from("student_enrollments")
        .update({
          class_id: classId,
          roll_no,
        })
        .eq("id", existingEnrollId)
        .eq("school_id", schoolId);

      if (eUpdErr) {
        errors.push({
          rowNumber,
          identifier,
          message: `Student saved, but enrollment update failed: ${eUpdErr.message}`,
        });
      }
    } else {
      const { data: eIns, error: eInsErr } = await auth.supabase
        .from("student_enrollments")
        .insert({
          school_id: schoolId,
          academic_session_id: sessionId,
          student_id: studentId,
          class_id: classId,
          roll_no,
          enrollment_status: "active",
        })
        .select("id")
        .single<{ id: string }>();

      if (eInsErr || !eIns) {
        errors.push({
          rowNumber,
          identifier,
          message: `Student saved, but enrollment failed: ${
            eInsErr?.message ?? "Unknown error"
          }`,
        });
      } else {
        enrollmentByStudent.set(studentId, eIns.id);
      }
    }
  }

  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "BULK_IMPORT_STUDENTS",
    entity_type: "students",
    details: {
      file_name: String(body.fileName ?? "unknown"),
      session_name: sessionRes.session.name,
      total_rows: body.rows.length,
      inserted,
      updated,
      failed,
    },
  });

  const result: BulkImportApiResult = {
    inserted,
    updated,
    failed,
    errors,
    ...(auditError
      ? {
          auditWarning: `Import finished, but audit log failed: ${auditError.message}`,
        }
      : {}),
  };

  return NextResponse.json(result, { status: 200 });
}
