import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { isValidUuid } from "@/lib/super-admin/validation";
import {
  LOGBOOK_COMPLETION_STATUSES,
  type LogbookCompletionStatus,
} from "@/types/sprint4c";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "teacher"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid log entry ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (typeof body.topic_taught === "string") {
    const t = body.topic_taught.trim().slice(0, 300);
    if (t.length < 2) {
      return NextResponse.json({ error: "Topic too short." }, { status: 400 });
    }
    updates.topic_taught = t;
  }
  if (body.classwork !== undefined) {
    updates.classwork =
      String(body.classwork ?? "").trim().slice(0, 800) || null;
  }
  if (body.homework !== undefined) {
    updates.homework = String(body.homework ?? "").trim().slice(0, 800) || null;
  }
  if (body.period_no !== undefined) {
    const v = body.period_no;
    updates.period_no =
      v === "" || v === null ? null : Math.max(1, Math.min(12, Math.floor(Number(v))));
  }
  if (typeof body.completion_status === "string") {
    const cs = body.completion_status.trim().toLowerCase();
    if (!LOGBOOK_COMPLETION_STATUSES.includes(cs as LogbookCompletionStatus)) {
      return NextResponse.json(
        { error: "Invalid completion status." },
        { status: 400 }
      );
    }
    updates.completion_status = cs;
  }

  const { data: updated, error } = await auth.supabase
    .from("daily_logbooks")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select(
      "id, teacher_id, class_id, subject_id, log_date, period_no, topic_taught, classwork, homework, completion_status, created_at"
    )
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to update log entry: ${error.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json({ error: "Log entry not found." }, { status: 404 });
  }

  return NextResponse.json({ entry: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "teacher"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid log entry ID." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("daily_logbooks")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to delete log entry: ${error.message}` },
      { status: 500 }
    );
  }
  if (!deleted) {
    return NextResponse.json({ error: "Log entry not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
