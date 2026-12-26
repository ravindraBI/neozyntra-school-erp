import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { formatTenDigitIndianPhone } from "@/lib/attendance/format";
import {
  createFamilyRecord,
  generateNextAdmissionNo,
} from "@/lib/school/families";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { FamilyRecord } from "@/types/students";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "clerk"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    rawBody = {};
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;
  const overrideClassId =
    typeof body.class_id === "string" && isValidUuid(body.class_id)
      ? body.class_id
      : null;

  const schoolId = auth.school.id;

  const { data: app, error: fetchErr } = await auth.supabase
    .from("admission_applications")
    .select(
      "id, academic_session_id, reg_no, stage, student_name, gender, dob, applying_class_id, father_name, mother_name, phone, whatsapp_number, village, previous_school, converted_student_id"
    )
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      academic_session_id: string | null;
      reg_no: string;
      stage: string;
      student_name: string;
      gender: string | null;
      dob: string | null;
      applying_class_id: string | null;
      father_name: string | null;
      mother_name: string | null;
      phone: string;
      whatsapp_number: string | null;
      village: string | null;
      previous_school: string | null;
      converted_student_id: string | null;
    }>();

  if (fetchErr || !app) {
    return NextResponse.json({ error: "Application not found." }, { status: 404 });
  }

  if (app.stage === "enrolled" || app.converted_student_id) {
    return NextResponse.json(
      { error: "This application has already been enrolled as a student." },
      { status: 409 }
    );
  }
  if (app.stage === "rejected" || app.stage === "cancelled") {
    return NextResponse.json(
      { error: "Cannot enroll a rejected or cancelled application." },
      { status: 400 }
    );
  }

  const classId = overrideClassId || app.applying_class_id;
  if (!classId) {
    return NextResponse.json(
      { error: "Assign a target class before enrolling this student." },
      { status: 400 }
    );
  }

  // Enforce SaaS student quota strictly before creating student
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

  const [sessionRes, classRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, app.academic_session_id),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("id", classId)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string; name: string; section: string }>(),
  ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  if (!classRes.data) {
    return NextResponse.json(
      { error: "Applying class no longer exists." },
      { status: 404 }
    );
  }

  const session = sessionRes.session;
  const yearMatch = session.name.match(/\d{4}/);
  const admYear = yearMatch ? Number(yearMatch[0]) : new Date().getFullYear();
  const phone = formatTenDigitIndianPhone(app.phone) || app.phone;
  const fatherName = app.father_name?.trim() || "Parent / Guardian";

  // Find or create family record
  let family: FamilyRecord | null = null;
  let createdFamilyId: string | null = null;

  const { data: famByPhone } = await auth.supabase
    .from("families")
    .select(
      "id, school_id, family_code, father_name, mother_name, primary_phone, alt_phone, address, created_at"
    )
    .eq("school_id", schoolId)
    .eq("primary_phone", phone)
    .maybeSingle<FamilyRecord>();

  if (famByPhone) {
    family = famByPhone;
  } else {
    const created = await createFamilyRecord(auth.supabase, schoolId, {
      father_name: fatherName,
      mother_name: app.mother_name,
      primary_phone: phone,
      alt_phone:
        app.whatsapp_number && app.whatsapp_number !== phone
          ? app.whatsapp_number
          : null,
      address: app.village,
    });
    if (!created.family) {
      return NextResponse.json(
        { error: `Failed to create family record: ${created.error}` },
        { status: 500 }
      );
    }
    family = created.family;
    createdFamilyId = created.family.id;
  }

  const admissionNo = await generateNextAdmissionNo(
    auth.supabase,
    schoolId,
    admYear
  );
  const validGender =
    app.gender === "Male" || app.gender === "Female" || app.gender === "Other"
      ? app.gender
      : null;

  // Insert student row
  const { data: student, error: stuErr } = await auth.supabase
    .from("students")
    .insert({
      school_id: schoolId,
      family_id: family.id,
      admission_no: admissionNo,
      full_name: app.student_name,
      gender: validGender,
      dob: app.dob,
      father_name: fatherName,
      mother_name: app.mother_name,
      phone,
      alt_phone:
        app.whatsapp_number && app.whatsapp_number !== phone
          ? app.whatsapp_number
          : null,
      address: app.village,
      previous_school: app.previous_school,
      admission_date: getTodayDateString(),
      status: "active",
    })
    .select("id, admission_no, full_name")
    .single<{ id: string; admission_no: string; full_name: string }>();

  if (stuErr || !student) {
    if (createdFamilyId) {
      await auth.supabase
        .from("families")
        .delete()
        .eq("id", createdFamilyId)
        .eq("school_id", schoolId);
    }
    return NextResponse.json(
      { error: `Failed to create student: ${stuErr?.message ?? "Unknown error"}` },
      { status: 500 }
    );
  }

  // Insert active enrollment (roll back student + created family if this fails)
  const { error: enrErr } = await auth.supabase
    .from("student_enrollments")
    .insert({
      school_id: schoolId,
      academic_session_id: session.id,
      student_id: student.id,
      class_id: classRes.data.id,
      enrollment_status: "active",
    });

  if (enrErr) {
    await auth.supabase
      .from("students")
      .delete()
      .eq("id", student.id)
      .eq("school_id", schoolId);
    if (createdFamilyId) {
      await auth.supabase
        .from("families")
        .delete()
        .eq("id", createdFamilyId)
        .eq("school_id", schoolId);
    }
    return NextResponse.json(
      { error: `Enrollment failed and was rolled back: ${enrErr.message}` },
      { status: 500 }
    );
  }

  // Link application & mark stage = 'enrolled'
  await auth.supabase
    .from("admission_applications")
    .update({
      stage: "enrolled",
      converted_student_id: student.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("school_id", schoolId);

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "ADMISSION_ENROLLED",
    entity_type: "admission_application",
    details: {
      application_id: id,
      reg_no: app.reg_no,
      student_id: student.id,
      admission_no: student.admission_no,
      student_name: student.full_name,
      class_label: `${classRes.data.name} - ${classRes.data.section}`,
      family_code: family.family_code,
      family_created: Boolean(createdFamilyId),
    },
  });

  return NextResponse.json(
    {
      student,
      familyCode: family.family_code,
      familyCreated: Boolean(createdFamilyId),
      classLabel: `${classRes.data.name} - ${classRes.data.section}`,
    },
    { status: 200 }
  );
}
