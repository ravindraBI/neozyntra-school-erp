import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateExamUpdate } from "@/lib/exams/validation";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { ExamRecord } from "@/types/exams";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid exam ID." }, { status: 400 });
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

  const validation = validateExamUpdate(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const updates = validation.data;

  // Validate start/end date order against existing exam when only one is supplied.
  if ("start_date" in updates || "end_date" in updates) {
    const { data: existing } = await auth.supabase
      .from("exams")
      .select("start_date, end_date")
      .eq("id", id)
      .eq("school_id", schoolId)
      .maybeSingle<{ start_date: string | null; end_date: string | null }>();

    if (!existing) {
      return NextResponse.json({ error: "Exam not found." }, { status: 404 });
    }
    const startVal =
      "start_date" in updates ? updates.start_date : existing.start_date;
    const endVal = "end_date" in updates ? updates.end_date : existing.end_date;
    if (startVal && endVal && endVal < startVal) {
      return NextResponse.json(
        { error: "End date must be on or after the start date." },
        { status: 400 }
      );
    }
  }

  const { data: updated, error: updateErr } = await auth.supabase
    .from("exams")
    .update({
      ...updates,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("school_id", schoolId)
    .select(
      "id, school_id, academic_session_id, name, exam_type, start_date, end_date, status, passing_percentage, created_at, updated_at"
    )
    .maybeSingle<ExamRecord>();

  if (updateErr) {
    return NextResponse.json(
      { error: `Failed to update exam: ${updateErr.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json({ error: "Exam not found." }, { status: 404 });
  }

  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "EXAM_UPDATED",
    entity_type: "exam",
    details: {
      exam_id: updated.id,
      name: updated.name,
      changes: updates,
    },
  });

  return NextResponse.json(
    {
      exam: updated,
      ...(auditError ? { auditWarning: auditError.message } : {}),
    },
    { status: 200 }
  );
}

export async function DELETE(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid exam ID." }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const confirmed = searchParams.get("confirm") === "true";
  const schoolId = auth.school.id;

  const { data: existing, error: fetchErr } = await auth.supabase
    .from("exams")
    .select("id, name, status")
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<{ id: string; name: string; status: string }>();

  if (fetchErr) {
    return NextResponse.json(
      { error: `Failed to verify exam: ${fetchErr.message}` },
      { status: 500 }
    );
  }
  if (!existing) {
    return NextResponse.json({ error: "Exam not found." }, { status: 404 });
  }
  if (existing.status !== "draft" && !confirmed) {
    return NextResponse.json(
      {
        error:
          "Only draft exams can be deleted without explicit confirmation. Pass ?confirm=true to delete this exam and all its schedules/marks.",
      },
      { status: 409 }
    );
  }

  const { error: deleteErr } = await auth.supabase
    .from("exams")
    .delete()
    .eq("id", id)
    .eq("school_id", schoolId);

  if (deleteErr) {
    return NextResponse.json(
      { error: `Failed to delete exam: ${deleteErr.message}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "EXAM_DELETED",
    entity_type: "exam",
    details: {
      exam_id: id,
      name: existing.name,
      previous_status: existing.status,
    },
  });

  return NextResponse.json({ deleted: true, id }, { status: 200 });
}
