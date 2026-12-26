import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { detectImageFormat } from "@/lib/school/validation";

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB
const BUCKET = "school-assets";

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

  const assetKind = String(formData.get("kind") ?? "").trim().toLowerCase();
  if (assetKind !== "signature" && assetKind !== "stamp") {
    return NextResponse.json(
      { error: "Asset kind must be 'signature' or 'stamp'." },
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

  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "Image must be between 1 byte and 2 MB." },
      { status: 400 }
    );
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageFormat(buffer);
  if (!detected) {
    return NextResponse.json(
      { error: "Only valid PNG, JPG, or WEBP images are allowed." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const storagePath = `schools/${schoolId}/branding/${assetKind}-${Date.now()}.${detected.ext}`;
  const supabaseAdmin = createAdminClient();

  const { error: uploadError } = await supabaseAdmin.storage
    .from(BUCKET)
    .upload(storagePath, buffer, {
      contentType: detected.mime,
      cacheControl: "31536000",
      upsert: true,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: `Failed to upload image: ${uploadError.message}` },
      { status: 500 }
    );
  }

  const { data: publicUrlData } = supabaseAdmin.storage
    .from(BUCKET)
    .getPublicUrl(storagePath);
  const publicUrl = publicUrlData.publicUrl;

  const column =
    assetKind === "signature" ? "principal_signature_url" : "school_stamp_url";

  const { data: existing } = await supabaseAdmin
    .from("school_settings")
    .select("id")
    .eq("school_id", schoolId)
    .maybeSingle();

  if (existing) {
    const { error: updErr } = await supabaseAdmin
      .from("school_settings")
      .update({ [column]: publicUrl, updated_at: new Date().toISOString() })
      .eq("id", existing.id)
      .eq("school_id", schoolId);
    if (updErr) {
      return NextResponse.json(
        { error: `Uploaded, but failed to save URL: ${updErr.message}` },
        { status: 500 }
      );
    }
  } else {
    const { error: insErr } = await supabaseAdmin
      .from("school_settings")
      .insert({
        school_id: schoolId,
        [column]: publicUrl,
        updated_at: new Date().toISOString(),
      });
    if (insErr) {
      return NextResponse.json(
        { error: `Uploaded, but failed to initialize settings: ${insErr.message}` },
        { status: 500 }
      );
    }
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "BRANDING_ASSET_UPDATED",
    entity_type: "school_settings",
    details: { kind: assetKind, storage_path: storagePath },
  });

  return NextResponse.json(
    { kind: assetKind, url: publicUrl },
    { status: 200 }
  );
}
