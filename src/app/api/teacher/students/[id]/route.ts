import { NextResponse } from "next/server";
import {
  getTeacherAssignedClassIds,
  requireTeacherApi,
} from "@/lib/auth/require-teacher";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateTeacherStudentPatchPayload } from "@/lib/school/students-validation";
import { detectImageFormat } from "@/lib/school/validation";
import { isValidUuid } from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const SENSITIVE_KEYS = new Set(["aadhaar_no", "bank_account_no"]);

async function verifyClassTeacherOwnership(
  studentId: string,
  auth: Extract<Awaited<ReturnType<typeof requireTeacherApi>>, { authorized: true }>
): Promise<
  | { ok: true; student: { id: string; full_name: string; admission_no: string }; classId: string }
  | { ok: false; response: NextResponse }
> {
  if (!isValidUuid(studentId)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Invalid student ID." }, { status: 400 }),
    };
  }

  const { supabase, school, teacher, session } = auth;
  const [assigned, studentRes, enrollRes] = await Promise.all([
    getTeacherAssignedClassIds(supabase, school.id, session.id, teacher.id),
    supabase
      .from("students")
      .select("id, full_name, admission_no")
      .eq("id", studentId)
      .eq("school_id", school.id)
      .eq("status", "active")
      .maybeSingle<{ id: string; full_name: string; admission_no: string }>(),
    supabase
      .from("student_enrollments")
      .select("class_id")
      .eq("school_id", school.id)
      .eq("academic_session_id", session.id)
      .eq("student_id", studentId)
      .eq("enrollment_status", "active")
      .maybeSingle<{ class_id: string }>(),
  ]);

  if (!studentRes.data || !enrollRes.data) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Student not found in the current active session." },
        { status: 404 }
      ),
    };
  }

  if (!assigned.classTeacherClassIds.includes(enrollRes.data.class_id)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Access denied: Only the designated Class Teacher can edit this student's profile or photo.",
        },
        { status: 403 }
      ),
    };
  }

  return {
    ok: true,
    student: studentRes.data,
    classId: enrollRes.data.class_id,
  };
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  const check = await verifyClassTeacherOwnership(id, auth);
  if (!check.ok) return check.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const validation = validateTeacherStudentPatchPayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const updates = validation.data;
  const supabaseAdmin = createAdminClient();

  const { data: updated, error: updErr } = await supabaseAdmin
    .from("students")
    .update({
      ...updates,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select(
      "id, blood_group, scholar_no, apaar_id, pen_no, samagra_id, family_samagra_id, aadhaar_no, name_as_per_aadhaar, caste, religion, bank_account_holder, bank_account_no, bank_ifsc, bank_name, address, photo_url"
    )
    .single();

  if (updErr || !updated) {
    return NextResponse.json(
      { error: `Failed to update student: ${updErr?.message ?? "Unknown error"}` },
      { status: 500 }
    );
  }

  const changedFields = Object.keys(updates).map((k) =>
    SENSITIVE_KEYS.has(k) ? `${k}_updated` : k
  );

  await supabaseAdmin.from("audit_logs").insert({
    school_id: auth.school.id,
    user_id: auth.profile.id,
    action: "TEACHER_UPDATED_STUDENT",
    entity_type: "student",
    details: {
      student_id: id,
      admission_no: check.student.admission_no,
      student_name: check.student.full_name,
      class_id: check.classId,
      teacher_id: auth.teacher.id,
      teacher_name: auth.teacher.full_name,
      changed_fields: changedFields,
    },
  });

  return NextResponse.json({ student: updated }, { status: 200 });
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  const check = await verifyClassTeacherOwnership(id, auth);
  if (!check.ok) return check.response;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart form-data upload." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Please select an image file to upload." },
      { status: 400 }
    );
  }
  if (file.size <= 0 || file.size > MAX_PHOTO_BYTES) {
    return NextResponse.json(
      { error: "Image file must be 2 MB or smaller." },
      { status: 400 }
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageFormat(bytes);
  if (!detected) {
    return NextResponse.json(
      { error: "Only valid PNG, JPG, or WEBP images are allowed." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const storagePath = `schools/${schoolId}/photos/student-${id}-${Date.now()}.${detected.ext}`;
  const supabaseAdmin = createAdminClient();

  const { error: uploadErr } = await supabaseAdmin.storage
    .from("school-assets")
    .upload(storagePath, bytes, {
      contentType: detected.mime,
      upsert: false,
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: `Photo upload failed: ${uploadErr.message}` },
      { status: 500 }
    );
  }

  const { data: urlData } = supabaseAdmin.storage
    .from("school-assets")
    .getPublicUrl(storagePath);
  const publicUrl = urlData.publicUrl;

  const { error: dbErr } = await supabaseAdmin
    .from("students")
    .update({ photo_url: publicUrl, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("school_id", schoolId);

  if (dbErr) {
    return NextResponse.json(
      { error: `Uploaded photo, but failed to save URL: ${dbErr.message}` },
      { status: 500 }
    );
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "TEACHER_UPDATED_STUDENT",
    entity_type: "student",
    details: {
      student_id: id,
      admission_no: check.student.admission_no,
      student_name: check.student.full_name,
      class_id: check.classId,
      teacher_id: auth.teacher.id,
      teacher_name: auth.teacher.full_name,
      changed_fields: ["photo_url"],
    },
  });

  return NextResponse.json({ photoUrl: publicUrl, storagePath }, { status: 200 });
}
