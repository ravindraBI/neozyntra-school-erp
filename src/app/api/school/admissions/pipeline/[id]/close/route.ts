import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "clerk"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;
  const nextStage = String(body.stage ?? "").trim().toLowerCase();
  const reason = String(body.notes ?? "").trim().slice(0, 500);

  if (nextStage !== "rejected" && nextStage !== "cancelled") {
    return NextResponse.json(
      { error: "Stage must be rejected or cancelled." },
      { status: 400 }
    );
  }
  if (reason.length < 2) {
    return NextResponse.json(
      { error: "Please enter a brief reason/note." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const { data: app, error: fetchErr } = await auth.supabase
    .from("admission_applications")
    .select("id, reg_no, stage, student_name, notes")
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      reg_no: string;
      stage: string;
      student_name: string;
      notes: string | null;
    }>();

  if (fetchErr || !app) {
    return NextResponse.json({ error: "Application not found." }, { status: 404 });
  }
  if (app.stage === "enrolled") {
    return NextResponse.json(
      { error: "Enrolled applications cannot be rejected or cancelled." },
      { status: 400 }
    );
  }

  const tag = `[${nextStage.toUpperCase()}] ${reason}`;
  const updatedNotes = app.notes ? `${app.notes}\n${tag}` : tag;

  const { error: updateErr } = await auth.supabase
    .from("admission_applications")
    .update({
      stage: nextStage,
      notes: updatedNotes,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("school_id", schoolId);

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: nextStage === "rejected" ? "ADMISSION_REJECTED" : "ADMISSION_CANCELLED",
    entity_type: "admission_application",
    details: {
      application_id: id,
      reg_no: app.reg_no,
      student_name: app.student_name,
      reason,
    },
  });

  return NextResponse.json({ updated: true, stage: nextStage }, { status: 200 });
}
