import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { DocumentItem } from "@/types/sprint4b";

const MAX_DOC_BYTES = 5 * 1024 * 1024;
const ALLOWED_DOC_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
};
const VALID_CATEGORIES = new Set([
  "school_record",
  "circular",
  "student_doc",
  "staff_doc",
  "affiliation",
]);

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const category = (searchParams.get("category") ?? "all").trim();
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();

  let query = auth.supabase
    .from("documents")
    .select(
      "id, school_id, title, category, entity_type, entity_id, file_url, storage_path, file_type, file_size_kb, notes, uploaded_by, created_at"
    )
    .eq("school_id", auth.school.id)
    .order("created_at", { ascending: false });

  if (category !== "all" && VALID_CATEGORIES.has(category)) {
    query = query.eq("category", category);
  }

  const { data, error } = await query.returns<DocumentItem[]>();
  if (error) {
    return NextResponse.json(
      { error: `Failed to fetch documents: ${error.message}` },
      { status: 500 }
    );
  }

  const items = search
    ? (data ?? []).filter(
        (d) =>
          d.title.toLowerCase().includes(search) ||
          (d.notes ?? "").toLowerCase().includes(search)
      )
    : data ?? [];

  return NextResponse.json({ documents: items }, { status: 200 });
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser([
    "school_admin",
    "clerk",
    "staff",
    "accountant",
  ]);
  if (!auth.authorized) return auth.response;

  const contentType = request.headers.get("content-type") ?? "";
  const schoolId = auth.school.id;
  const supabaseAdmin = createAdminClient();

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const title = String(formData.get("title") ?? "").trim().slice(0, 140);
    const categoryRaw = String(formData.get("category") ?? "school_record").trim();
    const category = VALID_CATEGORIES.has(categoryRaw)
      ? categoryRaw
      : "school_record";
    const entityType = formData.get("entity_type")
      ? String(formData.get("entity_type")).trim()
      : null;
    const entityIdRaw = formData.get("entity_id")
      ? String(formData.get("entity_id")).trim()
      : null;
    const notes = formData.get("notes")
      ? String(formData.get("notes")).trim().slice(0, 300)
      : null;
    const file = formData.get("file");

    if (title.length < 2) {
      return NextResponse.json(
        { error: "Document title is required." },
        { status: 400 }
      );
    }
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach a PDF or image file." },
        { status: 400 }
      );
    }

    const ext = ALLOWED_DOC_MIME[file.type.toLowerCase()];
    if (!ext) {
      return NextResponse.json(
        { error: "Only PDF, PNG, JPG, and WEBP files are allowed." },
        { status: 400 }
      );
    }
    if (file.size <= 0 || file.size > MAX_DOC_BYTES) {
      return NextResponse.json(
        { error: "File size must be 5 MB or smaller." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const storagePath = `schools/${schoolId}/docs/${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.${ext}`;

    const { error: uploadErr } = await supabaseAdmin.storage
      .from("school-assets")
      .upload(storagePath, buffer, {
        contentType: file.type,
        cacheControl: "31536000",
        upsert: true,
      });

    if (uploadErr) {
      return NextResponse.json(
        { error: `Upload failed: ${uploadErr.message}` },
        { status: 500 }
      );
    }

    const { data: urlData } = supabaseAdmin.storage
      .from("school-assets")
      .getPublicUrl(storagePath);

    const { data: inserted, error: insertErr } = await auth.supabase
      .from("documents")
      .insert({
        school_id: schoolId,
        title,
        category,
        entity_type: entityType || null,
        entity_id: entityIdRaw && isValidUuid(entityIdRaw) ? entityIdRaw : null,
        file_url: urlData.publicUrl,
        storage_path: storagePath,
        file_type: ext.toUpperCase(),
        file_size_kb: Math.max(1, Math.round(file.size / 1024)),
        notes: notes || null,
        uploaded_by: auth.profile.id,
      })
      .select("id, title, file_url")
      .single();

    if (insertErr || !inserted) {
      await supabaseAdmin.storage.from("school-assets").remove([storagePath]);
      return NextResponse.json(
        { error: `Failed to save document metadata: ${insertErr?.message ?? ""}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ document: inserted }, { status: 201 });
  }

  // External URL link mode
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const title = String(body.title ?? "").trim().slice(0, 140);
  const categoryRaw = String(body.category ?? "school_record").trim();
  const category = VALID_CATEGORIES.has(categoryRaw)
    ? categoryRaw
    : "school_record";
  const fileUrl = String(body.file_url ?? "").trim();

  if (title.length < 2) {
    return NextResponse.json({ error: "Title is required." }, { status: 400 });
  }
  if (!/^https?:\/\//i.test(fileUrl)) {
    return NextResponse.json(
      { error: "Provide a valid http(s):// URL." },
      { status: 400 }
    );
  }

  const { data: inserted, error: insertErr } = await auth.supabase
    .from("documents")
    .insert({
      school_id: schoolId,
      title,
      category,
      entity_type: body.entity_type ? String(body.entity_type) : null,
      entity_id:
        body.entity_id && isValidUuid(String(body.entity_id))
          ? String(body.entity_id)
          : null,
      file_url: fileUrl,
      storage_path: null,
      file_type: "LINK",
      file_size_kb: null,
      notes: body.notes ? String(body.notes).trim().slice(0, 300) : null,
      uploaded_by: auth.profile.id,
    })
    .select("id, title, file_url")
    .single();

  if (insertErr || !inserted) {
    return NextResponse.json(
      { error: `Failed to save document link: ${insertErr?.message ?? ""}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ document: inserted }, { status: 201 });
}

export async function DELETE(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") ?? "").trim();
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Valid id required." }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const { data: doc } = await auth.supabase
    .from("documents")
    .select("id, storage_path")
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<{ id: string; storage_path: string | null }>();

  if (!doc) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  const { error: delErr } = await auth.supabase
    .from("documents")
    .delete()
    .eq("id", id)
    .eq("school_id", schoolId);

  if (delErr) {
    return NextResponse.json(
      { error: `Failed to delete document: ${delErr.message}` },
      { status: 500 }
    );
  }

  if (doc.storage_path) {
    const supabaseAdmin = createAdminClient();
    await supabaseAdmin.storage.from("school-assets").remove([doc.storage_path]);
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
