import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUuid } from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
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
  const reinstateReason = String(body.reinstate_reason ?? body.reason ?? "")
    .trim()
    .slice(0, 300);

  if (reinstateReason.length < 3) {
    return NextResponse.json(
      { error: "Reinstate reason (minimum 3 characters) is required." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const [recRes, currentSessionRes] = await Promise.all([
    auth.supabase
      .from("tc_records")
      .select("id, student_id, academic_session_id, doc_type, tc_number, status, reinstated_at")
      .eq("id", id)
      .eq("school_id", schoolId)
      .maybeSingle<{
        id: string;
        student_id: string;
        academic_session_id: string;
        doc_type: string;
        tc_number: string;
        status: string;
        reinstated_at: string | null;
      }>(),
    resolveSchoolSession(auth.supabase, schoolId, null),
  ]);

  const rec = recRes.data;
  if (!rec) {
    return NextResponse.json({ error: "Certificate not found." }, { status: 404 });
  }
  if (rec.reinstated_at) {
    return NextResponse.json(
      { error: "Student has already been reinstated from this certificate." },
      { status: 409 }
    );
  }

  const nowIso = new Date().toISOString();
  const supabaseAdmin = createAdminClient();

  const { error: tcErr } = await supabaseAdmin
    .from("tc_records")
    .update({
      status: "cancelled",
      reinstated_at: nowIso,
      reinstated_by: auth.profile.id,
      reinstate_reason: reinstateReason,
    })
    .eq("id", id)
    .eq("school_id", schoolId);

  if (tcErr) {
    return NextResponse.json(
      { error: `Failed to update TC record: ${tcErr.message}` },
      { status: 500 }
    );
  }

  const sessionIds = new Set<string>([rec.academic_session_id]);
  if (currentSessionRes.session?.id) {
    sessionIds.add(currentSessionRes.session.id);
  }

  const [{ error: stErr }, { error: enrErr }] = await Promise.all([
    supabaseAdmin
      .from("students")
      .update({ status: "active", updated_at: nowIso })
      .eq("id", rec.student_id)
      .eq("school_id", schoolId),
    supabaseAdmin
      .from("student_enrollments")
      .update({ enrollment_status: "active" })
      .eq("student_id", rec.student_id)
      .eq("school_id", schoolId)
      .in("academic_session_id", Array.from(sessionIds)),
  ]);

  if (stErr || enrErr) {
    return NextResponse.json(
      {
        error: `TC marked reinstated, but restoring student status failed: ${
          stErr?.message ?? enrErr?.message
        }`,
      },
      { status: 500 }
    );
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "STUDENT_REINSTATED",
    entity_type: "tc_record",
    details: {
      tc_id: id,
      tc_number: rec.tc_number,
      student_id: rec.student_id,
      reinstate_reason: reinstateReason,
      reinstated_at: nowIso,
    },
  });

  return NextResponse.json(
    { reinstated: true, reinstated_at: nowIso },
    { status: 200 }
  );
}
