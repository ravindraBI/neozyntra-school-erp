import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidUuid } from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "teacher"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid activity ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = {};

  if (typeof body.activity_name === "string" && body.activity_name.trim().length >= 2) {
    updates.activity_name = body.activity_name.trim().slice(0, 140);
  }
  if (typeof body.level === "string") {
    updates.level = body.level.trim().slice(0, 40);
  }
  if (body.achievement !== undefined) {
    updates.achievement =
      String(body.achievement ?? "").trim().slice(0, 160) || null;
  }
  if (body.remarks !== undefined) {
    updates.remarks = String(body.remarks ?? "").trim().slice(0, 500) || null;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "No valid fields." }, { status: 400 });
  }

  const { data: updated, error } = await auth.supabase
    .from("student_activities")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id, activity_name, level, achievement, remarks")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!updated) {
    return NextResponse.json({ error: "Activity not found." }, { status: 404 });
  }

  return NextResponse.json({ activity: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "teacher"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid activity ID." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("student_activities")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!deleted) {
    return NextResponse.json({ error: "Activity not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
