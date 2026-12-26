import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";

const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
};

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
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
  const targetType = String(formData.get("targetType") ?? "").trim();
  const targetId = String(formData.get("targetId") ?? "").trim();

  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Please select an image file to upload." },
      { status: 400 }
    );
  }

  const ext = ALLOWED_MIME[file.type.toLowerCase()];
  if (!ext) {
    return NextResponse.json(
      { error: "Only PNG, JPG, and WEBP images are allowed." },
      { status: 400 }
    );
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "Image file must be 2 MB or smaller." },
      { status: 400 }
    );
  }
  if (!["student", "teacher", "logo", "bg"].includes(targetType)) {
    return NextResponse.json(
      { error: "targetType must be student, teacher, logo, or bg." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const supabaseAdmin = createAdminClient();

  if (targetType === "student" || targetType === "teacher") {
    if (!isValidUuid(targetId)) {
      return NextResponse.json(
        { error: "Valid targetId is required for student/teacher photo." },
        { status: 400 }
      );
    }
    const table = targetType === "student" ? "students" : "teachers";
    const { data: exists } = await auth.supabase
      .from(table)
      .select("id")
      .eq("id", targetId)
      .eq("school_id", schoolId)
      .maybeSingle();

    if (!exists) {
      return NextResponse.json(
        { error: `Target ${targetType} not found in your school.` },
        { status: 404 }
      );
    }
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const storagePath =
    targetType === "bg"
      ? `schools/${schoolId}/branding/id-bg-${Date.now()}.${ext}`
      : `schools/${schoolId}/photos/${targetType}-${
          targetId || "school"
        }-${Date.now()}.${ext}`;

  const { error: uploadErr } = await supabaseAdmin.storage
    .from("school-assets")
    .upload(storagePath, buffer, {
      contentType: file.type,
      cacheControl: "31536000",
      upsert: true,
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: `Storage upload failed: ${uploadErr.message}` },
      { status: 500 }
    );
  }

  const { data: urlData } = supabaseAdmin.storage
    .from("school-assets")
    .getPublicUrl(storagePath);
  const publicUrl = urlData.publicUrl;

  if (targetType === "student") {
    await supabaseAdmin
      .from("students")
      .update({ photo_url: publicUrl, updated_at: new Date().toISOString() })
      .eq("id", targetId)
      .eq("school_id", schoolId);
  } else if (targetType === "teacher") {
    await supabaseAdmin
      .from("teachers")
      .update({ photo_url: publicUrl, updated_at: new Date().toISOString() })
      .eq("id", targetId)
      .eq("school_id", schoolId);
  } else if (targetType === "logo") {
    await supabaseAdmin
      .from("schools")
      .update({ logo_url: publicUrl })
      .eq("id", schoolId);
  }

  return NextResponse.json(
    { photoUrl: publicUrl, storagePath },
    { status: 200 }
  );
}
