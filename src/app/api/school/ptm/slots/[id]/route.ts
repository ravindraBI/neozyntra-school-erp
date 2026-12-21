import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidUuid } from "@/lib/super-admin/validation";
import { PTM_SLOT_STATUSES, type PtmSlotStatus } from "@/types/sprint4c";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid PTM session ID." }, { status: 400 });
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
    if (!PTM_SLOT_STATUSES.includes(st as PtmSlotStatus)) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }
    updates.status = st;
  }
  if (typeof body.title === "string") {
    const t = body.title.trim().slice(0, 140);
    if (t.length >= 3) updates.title = t;
  }
  if (body.room_no !== undefined) {
    updates.room_no = String(body.room_no ?? "").trim().slice(0, 40) || null;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields to update." }, { status: 400 });
  }

  const { data: updated, error } = await auth.supabase
    .from("ptm_slots")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id, status, title, room_no")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to update PTM session: ${error.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json({ error: "PTM session not found." }, { status: 404 });
  }

  return NextResponse.json({ slot: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid PTM session ID." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("ptm_slots")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to delete PTM session: ${error.message}` },
      { status: 500 }
    );
  }
  if (!deleted) {
    return NextResponse.json({ error: "PTM session not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
