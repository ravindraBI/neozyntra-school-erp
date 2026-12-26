import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { detectImageFormat } from "@/lib/school/validation";

const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) {
    return auth.response;
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Request must be multipart/form-data." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Please attach an image file under the 'file' field." },
      { status: 400 }
    );
  }

  if (file.size === 0) {
    return NextResponse.json(
      { error: "Uploaded file is empty." },
      { status: 400 }
    );
  }

  if (file.size > MAX_LOGO_BYTES) {
    return NextResponse.json(
      { error: "Logo file must be 2 MB or smaller." },
      { status: 400 }
    );
  }

  if (file.type && !ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
    return NextResponse.json(
      { error: "Only PNG, JPG, and WEBP image files are allowed." },
      { status: 400 }
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const detected = detectImageFormat(bytes);

  if (!detected) {
    return NextResponse.json(
      {
        error:
          "Invalid image content. Please upload a valid PNG, JPG, or WEBP file.",
      },
      { status: 400 }
    );
  }

  const supabaseAdmin = createAdminClient();
  const schoolId = auth.school.id;
  const storagePath = `${schoolId}/logo-${Date.now()}.${detected.ext}`;

  const { error: uploadError } = await supabaseAdmin.storage
    .from("school-assets")
    .upload(storagePath, bytes, {
      contentType: detected.mime,
      cacheControl: "31536000",
      upsert: true,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: `Failed to upload logo: ${uploadError.message}` },
      { status: 500 }
    );
  }

  const {
    data: { publicUrl },
  } = supabaseAdmin.storage.from("school-assets").getPublicUrl(storagePath);

  const { error: updateError } = await supabaseAdmin
    .from("schools")
    .update({
      logo_url: publicUrl,
      updated_at: new Date().toISOString(),
    })
    .eq("id", schoolId);

  if (updateError) {
    // Roll back uploaded file so no orphaned logo remains in storage.
    await supabaseAdmin.storage.from("school-assets").remove([storagePath]);
    return NextResponse.json(
      {
        error: `Failed to save logo URL to school record: ${updateError.message}`,
      },
      { status: 500 }
    );
  }

  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "SCHOOL_LOGO_UPDATED",
    entity_type: "school",
    details: {
      school_code: auth.school.school_code,
      storage_path: storagePath,
      mime_type: detected.mime,
      file_size_bytes: file.size,
      previous_logo_url: auth.school.logo_url,
      new_logo_url: publicUrl,
    },
  });

  return NextResponse.json(
    {
      logoUrl: publicUrl,
      path: storagePath,
      ...(auditError
        ? {
            auditWarning: `Logo uploaded, but audit log write failed: ${auditError.message}`,
          }
        : {}),
    },
    { status: 200 }
  );
}
