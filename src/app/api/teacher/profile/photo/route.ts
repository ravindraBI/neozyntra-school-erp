import { NextResponse } from "next/server";
import { requireTeacherApi } from "@/lib/auth/require-teacher";
import { createAdminClient } from "@/lib/supabase/admin";
import { detectImageFormat } from "@/lib/school/validation";

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const BUCKET = "school-assets";

export async function POST(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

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
  const teacherId = auth.teacher.id;
  const storagePath = `schools/${schoolId}/photos/teacher-${teacherId}-${Date.now()}.${detected.ext}`;
  const supabaseAdmin = createAdminClient();

  const { error: uploadErr } = await supabaseAdmin.storage
    .from(BUCKET)
    .upload(storagePath, bytes, {
      contentType: detected.mime,
      cacheControl: "31536000",
      upsert: true,
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: `Photo upload failed: ${uploadErr.message}` },
      { status: 500 }
    );
  }

  const { data: urlData } = supabaseAdmin.storage
    .from(BUCKET)
    .getPublicUrl(storagePath);
  const publicUrl = urlData.publicUrl;

  // Strictly scoped to the authenticated teacher's own row within their school
  const { data: updated, error: dbErr } = await supabaseAdmin
    .from("teachers")
    .update({
      photo_url: publicUrl,
      updated_at: new Date().toISOString(),
    })
    .eq("id", teacherId)
    .eq("school_id", schoolId)
    .eq("user_profile_id", auth.user.id)
    .select("id, photo_url")
    .maybeSingle();

  if (dbErr || !updated) {
    return NextResponse.json(
      {
        error: `Uploaded photo, but failed to save URL: ${
          dbErr?.message ?? "Teacher record mismatch."
        }`,
      },
      { status: dbErr ? 500 : 403 }
    );
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "TEACHER_PHOTO_UPDATED",
    entity_type: "teacher",
    details: {
      teacher_id: teacherId,
      emp_code: auth.teacher.emp_code,
      full_name: auth.teacher.full_name,
      storage_path: storagePath,
    },
  });

  return NextResponse.json(
    { photoUrl: publicUrl, storagePath },
    { status: 200 }
  );
}
