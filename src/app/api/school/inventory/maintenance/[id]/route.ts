import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidUuid } from "@/lib/super-admin/validation";
import { MAINTENANCE_STATUSES } from "@/types/sprint4d";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "staff", "accountant"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid record ID." }, { status: 400 });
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
    if (
      !MAINTENANCE_STATUSES.includes(st as (typeof MAINTENANCE_STATUSES)[number])
    ) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }
    updates.status = st;
  }
  if (body.notes !== undefined) {
    updates.notes = String(body.notes ?? "").trim().slice(0, 500) || null;
  }

  const { data: updated, error } = await auth.supabase
    .from("asset_maintenance")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id, asset_id, status")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!updated)
    return NextResponse.json({ error: "Record not found." }, { status: 404 });

  if (updated.status === "completed" && body.restore_good === true) {
    await auth.supabase
      .from("assets")
      .update({ condition: "good", updated_at: new Date().toISOString() })
      .eq("id", updated.asset_id)
      .eq("school_id", auth.school.id);
  }

  return NextResponse.json({ record: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid record ID." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("asset_maintenance")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!deleted)
    return NextResponse.json({ error: "Record not found." }, { status: 404 });

  return NextResponse.json({ deleted: true }, { status: 200 });
}
