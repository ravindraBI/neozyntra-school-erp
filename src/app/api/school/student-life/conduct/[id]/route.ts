import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidUuid } from "@/lib/super-admin/validation";
import { CONDUCT_RATINGS } from "@/types/sprint4d";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "teacher"]);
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

  if (typeof body.rating === "string") {
    if (
      !CONDUCT_RATINGS.includes(body.rating as (typeof CONDUCT_RATINGS)[number])
    ) {
      return NextResponse.json({ error: "Invalid rating." }, { status: 400 });
    }
    updates.rating = body.rating;
  }
  if (typeof body.punctuality === "string") {
    updates.punctuality = body.punctuality.trim().slice(0, 40);
  }
  if (body.behavior_note !== undefined) {
    updates.behavior_note =
      String(body.behavior_note ?? "").trim().slice(0, 600) || null;
  }
  if (body.strengths !== undefined) {
    updates.strengths =
      String(body.strengths ?? "").trim().slice(0, 400) || null;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields." }, { status: 400 });
  }

  const { data: updated, error } = await auth.supabase
    .from("conduct_records")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id, rating, punctuality, behavior_note, strengths")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!updated) {
    return NextResponse.json({ error: "Record not found." }, { status: 404 });
  }

  return NextResponse.json({ record: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "teacher"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid record ID." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("conduct_records")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!deleted) {
    return NextResponse.json({ error: "Record not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
