import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";
import { SUPPORT_STATUSES } from "@/types/sprint4d";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "staff", "accountant"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid complaint ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = {};

  if (typeof body.status === "string") {
    const st = body.status.trim().toLowerCase();
    if (!SUPPORT_STATUSES.includes(st as (typeof SUPPORT_STATUSES)[number])) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }
    updates.status = st;
    if (st === "resolved" || st === "closed") {
      updates.resolved_at = new Date().toISOString();
    } else {
      updates.resolved_at = null;
    }
  }
  if (body.resolution_notes !== undefined) {
    updates.resolution_notes =
      String(body.resolution_notes ?? "").trim().slice(0, 1000) || null;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields." }, { status: 400 });
  }

  const { data: updated, error } = await auth.supabase
    .from("complaints")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id, complaint_no, status, resolution_notes, resolved_at")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!updated) {
    return NextResponse.json({ error: "Complaint not found." }, { status: 404 });
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: auth.school.id,
    user_id: auth.profile.id,
    action: "COMPLAINT_UPDATED",
    entity_type: "complaint",
    details: {
      complaint_id: id,
      complaint_no: updated.complaint_no,
      status: updated.status,
    },
  });

  return NextResponse.json({ complaint: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid complaint ID." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("complaints")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!deleted) {
    return NextResponse.json({ error: "Complaint not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
