import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  NOTICE_AUDIENCES,
  NOTICE_PRIORITIES,
  type NoticeAudience,
  type NoticePriority,
} from "@/types/sprint4c";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid notice ID." }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const { data: notice, error } = await auth.supabase
    .from("notices")
    .select(
      "id, academic_session_id, title, body, audience, class_id, priority, is_pinned, ref_no, expires_at, created_at"
    )
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      academic_session_id: string;
      title: string;
      body: string;
      audience: string;
      class_id: string | null;
      priority: string;
      is_pinned: boolean;
      ref_no: string | null;
      expires_at: string | null;
      created_at: string;
    }>();

  if (error || !notice) {
    return NextResponse.json({ error: "Notice not found." }, { status: 404 });
  }

  const [schoolRes, settingsRes, sessionRes, classRes] = await Promise.all([
    auth.supabase
      .from("schools")
      .select("name, school_code, logo_url, address, phone, email")
      .eq("id", schoolId)
      .single(),
    auth.supabase
      .from("school_settings")
      .select(
        "tagline, principal_signature_url, school_stamp_url, udise_code, short_name"
      )
      .eq("school_id", schoolId)
      .maybeSingle<{
        tagline: string | null;
        principal_signature_url: string | null;
        school_stamp_url: string | null;
        udise_code: string | null;
        short_name: string | null;
      }>(),
    auth.supabase
      .from("academic_sessions")
      .select("name")
      .eq("id", notice.academic_session_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ name: string }>(),
    notice.class_id
      ? auth.supabase
          .from("classes")
          .select("name, section")
          .eq("id", notice.class_id)
          .eq("school_id", schoolId)
          .maybeSingle<{ name: string; section: string }>()
      : Promise.resolve({ data: null }),
  ]);

  return NextResponse.json(
    {
      notice: {
        ...notice,
        class_label: classRes.data
          ? `${classRes.data.name} - ${classRes.data.section}`
          : null,
      },
      school: schoolRes.data,
      settings: settingsRes.data ?? {
        tagline: null,
        principal_signature_url: null,
        school_stamp_url: null,
        udise_code: null,
        short_name: null,
      },
      sessionName: sessionRes.data?.name ?? "",
    },
    { status: 200 }
  );
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid notice ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = {};

  if (typeof body.is_pinned === "boolean") {
    updates.is_pinned = body.is_pinned;
  }
  if (typeof body.title === "string") {
    const title = body.title.trim().slice(0, 160);
    if (title.length < 3) {
      return NextResponse.json(
        { error: "Title must be at least 3 characters." },
        { status: 400 }
      );
    }
    updates.title = title;
  }
  if (typeof body.body === "string") {
    const content = body.body.trim().slice(0, 2500);
    if (content.length < 5) {
      return NextResponse.json(
        { error: "Body must be at least 5 characters." },
        { status: 400 }
      );
    }
    updates.body = content;
  }
  if (typeof body.priority === "string") {
    const priority = body.priority.trim().toLowerCase();
    if (!NOTICE_PRIORITIES.includes(priority as NoticePriority)) {
      return NextResponse.json({ error: "Invalid priority." }, { status: 400 });
    }
    updates.priority = priority;
  }
  if (typeof body.audience === "string") {
    const audience = body.audience.trim().toLowerCase();
    if (!NOTICE_AUDIENCES.includes(audience as NoticeAudience)) {
      return NextResponse.json({ error: "Invalid audience." }, { status: 400 });
    }
    updates.audience = audience;
    if (audience !== "class") {
      updates.class_id = null;
    } else if (typeof body.class_id === "string" && isValidUuid(body.class_id)) {
      const { data: cls } = await auth.supabase
        .from("classes")
        .select("id")
        .eq("id", body.class_id)
        .eq("school_id", auth.school.id)
        .maybeSingle();
      if (!cls) {
        return NextResponse.json(
          { error: "Selected class not found." },
          { status: 404 }
        );
      }
      updates.class_id = body.class_id;
    }
  }
  if ("ref_no" in body) {
    updates.ref_no = String(body.ref_no ?? "").trim().slice(0, 60) || null;
  }
  if ("expires_at" in body) {
    const rawExp = String(body.expires_at ?? "").trim();
    if (rawExp && !isValidIsoDate(rawExp)) {
      return NextResponse.json(
        { error: "Expiry date must be a valid YYYY-MM-DD date." },
        { status: 400 }
      );
    }
    updates.expires_at = rawExp || null;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields to update." }, { status: 400 });
  }

  const { data: updated, error } = await auth.supabase
    .from("notices")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select(
      "id, title, body, audience, class_id, priority, is_pinned, ref_no, expires_at, created_at"
    )
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to update notice: ${error.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json({ error: "Notice not found." }, { status: 404 });
  }

  return NextResponse.json({ notice: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid notice ID." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("notices")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id, title")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to delete notice: ${error.message}` },
      { status: 500 }
    );
  }
  if (!deleted) {
    return NextResponse.json({ error: "Notice not found." }, { status: 404 });
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: auth.school.id,
    user_id: auth.profile.id,
    action: "NOTICE_DELETED",
    entity_type: "notice",
    details: { notice_id: id, title: deleted.title },
  });

  return NextResponse.json({ deleted: true }, { status: 200 });
}
