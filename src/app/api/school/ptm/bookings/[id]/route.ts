import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidUuid } from "@/lib/super-admin/validation";
import {
  PTM_BOOKING_STATUSES,
  type PtmBookingStatus,
} from "@/types/sprint4c";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "teacher", "staff"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid booking ID." }, { status: 400 });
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
    if (!PTM_BOOKING_STATUSES.includes(st as PtmBookingStatus)) {
      return NextResponse.json({ error: "Invalid booking status." }, { status: 400 });
    }
    updates.status = st;
  }
  if (body.discussion_notes !== undefined) {
    updates.discussion_notes =
      String(body.discussion_notes ?? "").trim().slice(0, 1000) || null;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields to update." }, { status: 400 });
  }

  const { data: updated, error } = await auth.supabase
    .from("ptm_bookings")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id, status, discussion_notes")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to update booking: ${error.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  return NextResponse.json({ booking: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid booking ID." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("ptm_bookings")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to delete booking: ${error.message}` },
      { status: 500 }
    );
  }
  if (!deleted) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
