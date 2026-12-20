import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { escapeLike } from "@/lib/school/academics-validation";
import {
  createFamilyRecord,
  generateNextAdmissionNo,
} from "@/lib/school/families";
import { validateAdmissionPayload } from "@/lib/school/students-validation";
import type {
  FamilyRecord,
  StudentEnrollmentRecord,
  StudentRecord,
} from "@/types/students";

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

  const validation = validateAdmissionPayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;

  // 1. Enforce SaaS student quota strictly before inserting.
  const { count: activeCountRaw, error: countError } = await auth.supabase
    .from("students")
    .select("id", { count: "exact", head: true })
    .eq("school_id", schoolId)
    .eq("status", "active");

  if (countError) {
    return NextResponse.json(
      { error: `Failed to verify student plan quota: ${countError.message}` },
      { status: 500 }
    );
  }

  const activeCount = activeCountRaw ?? 0;
  if (activeCount >= auth.school.max_students) {
    return NextResponse.json(
      {
        error: `Student limit reached for your plan (${activeCount}/${auth.school.max_students}). Contact support to upgrade.`,
      },
      { status: 403 }
    );
  }

  // 2. Verify active session & class belong to this school.
  const [sessionRes, classRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, input.academic_session_id),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("id", input.class_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string; name: string; section: string }>(),
  ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      {
        error:
          sessionRes.error ??
          "No active academic session found. Create one in School Settings first.",
      },
      { status: 400 }
    );
  }

  if (classRes.error || !classRes.data) {
    return NextResponse.json(
      { error: "Selected class does not belong to your school." },
      { status: 404 }
    );
  }

  const session = sessionRes.session;
  const sessionYearMatch = session.name.match(/\d{4}/);
  const admYear = sessionYearMatch
    ? Number(sessionYearMatch[0])
    : new Date().getFullYear();

  // 3. Determine & check unique admission_no.
  const admissionNo =
    input.admission_no ??
    (await generateNextAdmissionNo(auth.supabase, schoolId, admYear));

  const { data: dupAdm } = await auth.supabase
    .from("students")
    .select("id")
    .eq("school_id", schoolId)
    .ilike("admission_no", escapeLike(admissionNo))
    .maybeSingle();

  if (dupAdm) {
    return NextResponse.json(
      { error: `Admission number "${admissionNo}" is already in use.` },
      { status: 409 }
    );
  }

  // 4. Smart family linking (verified family_id OR lookup by school_id + phone OR create new).
  let family: FamilyRecord | null = null;
  let createdFamilyId: string | null = null;

  if (input.family_id) {
    const { data: existingFam, error: famErr } = await auth.supabase
      .from("families")
      .select(
        "id, school_id, family_code, father_name, mother_name, primary_phone, alt_phone, address, created_at"
      )
      .eq("id", input.family_id)
      .eq("school_id", schoolId)
      .maybeSingle<FamilyRecord>();

    if (famErr || !existingFam) {
      return NextResponse.json(
        { error: "Selected family record does not belong to your school." },
        { status: 404 }
      );
    }
    family = existingFam;
  } else {
    const { data: famByPhone } = await auth.supabase
      .from("families")
      .select(
        "id, school_id, family_code, father_name, mother_name, primary_phone, alt_phone, address, created_at"
      )
      .eq("school_id", schoolId)
      .eq("primary_phone", input.phone)
      .maybeSingle<FamilyRecord>();

    if (famByPhone) {
      family = famByPhone;
    } else {
      const created = await createFamilyRecord(auth.supabase, schoolId, {
        father_name: input.father_name,
        mother_name: input.mother_name,
        primary_phone: input.phone,
        alt_phone: input.alt_phone,
        address: input.address,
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
  }

  // 5. Insert student row.
  const { data: student, error: studentError } = await auth.supabase
    .from("students")
    .insert({
      school_id: schoolId,
      family_id: family.id,
      admission_no: admissionNo,
      full_name: input.full_name,
      gender: input.gender,
      dob: input.dob,
      father_name: input.father_name,
      mother_name: input.mother_name,
      phone: input.phone,
      alt_phone: input.alt_phone,
      category: input.category,
      aadhaar_no: input.aadhaar_no,
      samagra_id: input.samagra_id,
      address: input.address,
      admission_date: input.admission_date,
      status: "active",
    })
    .select(
      "id, school_id, family_id, admission_no, full_name, gender, dob, father_name, mother_name, phone, alt_phone, category, aadhaar_no, samagra_id, address, photo_url, admission_date, status, created_at, updated_at"
    )
    .single<StudentRecord>();

  if (studentError || !student) {
    if (createdFamilyId) {
      await auth.supabase
        .from("families")
        .delete()
        .eq("id", createdFamilyId)
        .eq("school_id", schoolId);
    }
    return NextResponse.json(
      {
        error: `Failed to admit student: ${
          studentError?.message ?? "Unknown error"
        }`,
      },
      { status: studentError?.code === "23505" ? 409 : 500 }
    );
  }

  // 6. Insert enrollment for the active session (roll back student if this fails).
  const { data: enrollment, error: enrollError } = await auth.supabase
    .from("student_enrollments")
    .insert({
      school_id: schoolId,
      academic_session_id: session.id,
      student_id: student.id,
      class_id: input.class_id,
      roll_no: input.roll_no,
      enrollment_status: "active",
    })
    .select(
      "id, school_id, academic_session_id, student_id, class_id, roll_no, enrollment_status, created_at"
    )
    .single<StudentEnrollmentRecord>();

  if (enrollError || !enrollment) {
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
      {
        error: `Enrollment failed and admission was rolled back: ${
          enrollError?.message ?? "Unknown error"
        }`,
      },
      { status: 500 }
    );
  }

  // 7. Audit log (never log Aadhaar).
  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "STUDENT_ADMITTED",
    entity_type: "student",
    details: {
      student_id: student.id,
      admission_no: student.admission_no,
      student_name: student.full_name,
      session_name: session.name,
      class_name: classRes.data.name,
      class_section: classRes.data.section,
      family_code: family.family_code,
      family_created: Boolean(createdFamilyId),
    },
  });

  return NextResponse.json(
    {
      student,
      enrollment,
      family,
      familyCreated: Boolean(createdFamilyId),
      className: classRes.data.name,
      classSection: classRes.data.section,
      sessionName: session.name,
      ...(auditError
        ? {
            auditWarning: `Student admitted, but audit log failed: ${auditError.message}`,
          }
        : {}),
    },
    { status: 201 }
  );
}
