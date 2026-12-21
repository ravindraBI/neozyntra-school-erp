import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import { CALENDAR_EVENT_TYPES, type CalendarEventType } from "@/types/sprint4c";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid event ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = {};

  if (typeof body.title === "string") {
    const title = body.title.trim().slice(0, 140);
    if (title.length < 2) {
      return NextResponse.json({ error: "Title too short." }, { status: 400 });
    }
    updates.title = title;
  }
  if (typeof body.event_type === "string") {
    const et = body.event_type.trim().toLowerCase();
    if (!CALENDAR_EVENT_TYPES.includes(et as CalendarEventType)) {
      return NextResponse.json({ error: "Invalid event type." }, { status: 400 });
    }
    updates.event_type = et;
  }
  if (typeof body.start_date === "string" && isValidIsoDate(body.start_date)) {
    updates.start_date = body.start_date;
  }
  if (typeof body.end_date === "string" && isValidIsoDate(body.end_date)) {
    updates.end_date = body.end_date;
  }
  if (typeof body.audience === "string") {
    updates.audience = body.audience.trim().toLowerCase().slice(0, 30) || "all";
  }
  if (body.description !== undefined) {
    updates.description =
      String(body.description ?? "").trim().slice(0, 600) || null;
  }

  if (
    typeof updates.start_date === "string" &&
    typeof updates.end_date === "string" &&
    updates.end_date < updates.start_date
  ) {
    return NextResponse.json(
      { error: "End date cannot be earlier than start date." },
      { status: 400 }
    );
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields to update." }, { status: 400 });
  }

  const { data: updated, error } = await auth.supabase
    .from("school_calendar")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id, title, event_type, start_date, end_date, audience, description")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to update event: ${error.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json({ error: "Event not found." }, { status: 404 });
  }

  return NextResponse.json(
    { event: { ...updated, source: "calendar", editable: true } },
    { status: 200 }
  );
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid event ID." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("school_calendar")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to delete event: ${error.message}` },
      { status: 500 }
    );
  }
  if (!deleted) {
    return NextResponse.json({ error: "Event not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
