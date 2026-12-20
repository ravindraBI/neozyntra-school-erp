import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidUuid } from "@/lib/super-admin/validation";
import { normalizeSqlTime } from "@/lib/timetable/validation";
import type { SchoolPeriodRecord } from "@/types/timetable";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid period ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  if (!rawBody || typeof rawBody !== "object") {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  const body = rawBody as Record<string, unknown>;
  const updates: Record<string, unknown> = {};

  if ("wing" in body && body.wing !== undefined) {
    const wing = String(body.wing).trim() || "All";
    if (wing.length > 40) {
      return NextResponse.json({ error: "Wing max length is 40." }, { status: 400 });
    }
    updates.wing = wing;
  }
  if ("period_number" in body && body.period_number !== undefined) {
    const n = Number(body.period_number);
    if (!Number.isInteger(n) || n < 0 || n > 30) {
      return NextResponse.json(
        { error: "Period number must be an integer between 0 and 30." },
        { status: 400 }
      );
    }
    updates.period_number = n;
  }
  if ("name" in body && body.name !== undefined) {
    const name = String(body.name).trim();
    if (!name || name.length > 60) {
      return NextResponse.json(
        { error: "Period name must be between 1 and 60 characters." },
        { status: 400 }
      );
    }
    updates.name = name;
  }
  if ("start_time" in body && body.start_time !== undefined) {
    const t = normalizeSqlTime(body.start_time);
    if (!t.ok) return NextResponse.json({ error: t.error }, { status: 400 });
    updates.start_time = t.value;
  }
  if ("end_time" in body && body.end_time !== undefined) {
    const t = normalizeSqlTime(body.end_time);
    if (!t.ok) return NextResponse.json({ error: t.error }, { status: 400 });
    updates.end_time = t.value;
  }
  if ("is_break" in body && body.is_break !== undefined) {
    updates.is_break = Boolean(body.is_break);
  }
  if ("is_active" in body && body.is_active !== undefined) {
    updates.is_active = Boolean(body.is_active);
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: "No valid fields provided to update." },
      { status: 400 }
    );
  }

  // Validate start < end against current record when either time changes
  if ("start_time" in updates || "end_time" in updates) {
    const { data: current } = await auth.supabase
      .from("school_periods")
      .select("start_time, end_time")
      .eq("id", id)
      .eq("school_id", auth.school.id)
      .maybeSingle<{ start_time: string; end_time: string }>();

    if (!current) {
      return NextResponse.json({ error: "Period not found." }, { status: 404 });
    }
    const startVal = String(updates.start_time ?? current.start_time);
    const endVal = String(updates.end_time ?? current.end_time);
    if (endVal <= startVal) {
      return NextResponse.json(
        { error: "End time must be later than start time." },
        { status: 400 }
      );
    }
  }

  const { data: updated, error } = await auth.supabase
    .from("school_periods")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select(
      "id, school_id, wing, period_number, name, start_time, end_time, is_break, is_active, created_at"
    )
    .maybeSingle<SchoolPeriodRecord>();

  if (error) {
    return NextResponse.json(
      { error: `Failed to update period: ${error.message}` },
      { status: error.code === "23505" ? 409 : 500 }
    );
  }
  if (!updated) {
    return NextResponse.json({ error: "Period not found." }, { status: 404 });
  }

  return NextResponse.json({ period: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid period ID." }, { status: 400 });
  }

  const { data, error } = await auth.supabase
    .from("school_periods")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to delete period: ${error.message}` },
      { status: 500 }
    );
  }
  if (!data) {
    return NextResponse.json({ error: "Period not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true, id }, { status: 200 });
}
