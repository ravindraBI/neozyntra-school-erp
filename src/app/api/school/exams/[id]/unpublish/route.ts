import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { ExamRecord } from "@/types/exams";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid exam ID." }, { status: 400 });
  }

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
  if (existing.status !== "published") {
    return NextResponse.json(
      { error: "Only published exams can be unpublished." },
      { status: 409 }
    );
  }

  const { data: updated, error: updateErr } = await auth.supabase
    .from("exams")
    .update({
      status: "marks_entry",
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("school_id", schoolId)
    .select(
      "id, school_id, academic_session_id, name, exam_type, start_date, end_date, status, passing_percentage, created_at, updated_at"
    )
    .single<ExamRecord>();

  if (updateErr || !updated) {
    return NextResponse.json(
      {
        error: `Failed to unpublish exam: ${updateErr?.message ?? "Unknown error"}`,
      },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "EXAM_UNPUBLISHED",
    entity_type: "exam",
    details: {
      exam_id: updated.id,
      name: updated.name,
      previous_status: existing.status,
      new_status: "marks_entry",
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
