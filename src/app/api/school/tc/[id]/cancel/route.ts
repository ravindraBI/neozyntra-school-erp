import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid certificate ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;
  const reason = String(body.reason ?? "").trim().slice(0, 250);
  if (reason.length < 3) {
    return NextResponse.json(
      { error: "Cancellation reason (min 3 chars) is required." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const { data: rec } = await auth.supabase
    .from("tc_records")
    .select("id, student_id, academic_session_id, doc_type, tc_number, status")
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      student_id: string;
      academic_session_id: string;
      doc_type: string;
      tc_number: string;
      status: string;
    }>();

  if (!rec) {
    return NextResponse.json({ error: "Certificate not found." }, { status: 404 });
  }
  if (rec.status === "cancelled") {
    return NextResponse.json(
      { error: "Certificate is already cancelled." },
      { status: 409 }
    );
  }

  const { error: updErr } = await auth.supabase
    .from("tc_records")
    .update({ status: "cancelled", remarks: `Cancelled: ${reason}` })
    .eq("id", id)
    .eq("school_id", schoolId);

  if (updErr) {
    return NextResponse.json(
      { error: `Failed to cancel certificate: ${updErr.message}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  if (rec.doc_type === "tc") {
    await Promise.all([
      supabaseAdmin
        .from("students")
        .update({ status: "active", updated_at: new Date().toISOString() })
        .eq("id", rec.student_id)
        .eq("school_id", schoolId),
      supabaseAdmin
        .from("student_enrollments")
        .update({ enrollment_status: "active" })
        .eq("student_id", rec.student_id)
        .eq("school_id", schoolId)
        .eq("academic_session_id", rec.academic_session_id),
    ]);
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "TC_CANCELLED",
    entity_type: "tc_record",
    details: {
      tc_id: id,
      tc_number: rec.tc_number,
      doc_type: rec.doc_type,
      reason,
    },
  });

  return NextResponse.json({ cancelled: true }, { status: 200 });
}
