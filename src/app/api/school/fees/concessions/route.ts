import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { recalculateStudentUnpaidDues } from "@/lib/fees/dues-sync";
import { validateConcessionCreate } from "@/lib/fees/validation";
import type { FeeConcessionItem, FeeConcessionRecord } from "@/types/fees";

const FEE_ROLES = ["school_admin", "accountant"] as const;

export async function GET(request: Request) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  if (!sessionRes.session) {
    return NextResponse.json(
      { concessions: [], activeSessionId: null, activeSessionName: null },
      { status: 200 }
    );
  }
  const sessionId = sessionRes.session.id;

  const [concRes, studentsRes, enrollRes, classesRes, headsRes] =
    await Promise.all([
      auth.supabase
        .from("fee_concessions")
        .select(
          "id, school_id, academic_session_id, student_id, fee_head_id, concession_type, value, reason, approved_by, is_active, created_at"
        )
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .order("created_at", { ascending: false })
        .returns<FeeConcessionRecord[]>(),
      auth.supabase
        .from("students")
        .select("id, full_name, admission_no")
        .eq("school_id", schoolId)
        .returns<{ id: string; full_name: string; admission_no: string }[]>(),
      auth.supabase
        .from("student_enrollments")
        .select("student_id, class_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .returns<{ student_id: string; class_id: string }[]>(),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string; section: string }[]>(),
      auth.supabase
        .from("fee_heads")
        .select("id, name")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string }[]>(),
    ]);

  if (concRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch concessions: ${concRes.error.message}` },
      { status: 500 }
    );
  }

  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
  const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
  const enrollClassMap = new Map<string, string>();
  for (const e of enrollRes.data ?? []) {
    const cls = classMap.get(e.class_id);
    if (cls) enrollClassMap.set(e.student_id, `${cls.name} - ${cls.section}`);
  }
  const headMap = new Map((headsRes.data ?? []).map((h) => [h.id, h.name]));

  const items: FeeConcessionItem[] = (concRes.data ?? []).map((row) => {
    const st = studentMap.get(row.student_id);
    return {
      ...row,
      value: Number(row.value),
      student_name: st?.full_name ?? "Unknown",
      admission_no: st?.admission_no ?? "",
      class_label: enrollClassMap.get(row.student_id) ?? "—",
      fee_head_name: row.fee_head_id ? headMap.get(row.fee_head_id) ?? null : null,
    };
  });

  return NextResponse.json(
    {
      concessions: items,
      activeSessionId: sessionId,
      activeSessionName: sessionRes.session.name,
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const validation = validateConcessionCreate(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;

  const [sessionRes, studentRes, headRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, input.academic_session_id),
    auth.supabase
      .from("students")
      .select("id, full_name, admission_no")
      .eq("id", input.student_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string; full_name: string; admission_no: string }>(),
    input.fee_head_id
      ? auth.supabase
          .from("fee_heads")
          .select("id, name")
          .eq("id", input.fee_head_id)
          .eq("school_id", schoolId)
          .maybeSingle<{ id: string; name: string }>()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  if (!studentRes.data) {
    return NextResponse.json(
      { error: "Selected student does not belong to your school." },
      { status: 404 }
    );
  }
  if (input.fee_head_id && !headRes.data) {
    return NextResponse.json(
      { error: "Selected fee head does not belong to your school." },
      { status: 404 }
    );
  }

  const sessionId = sessionRes.session.id;

  const { data: inserted, error: insertError } = await auth.supabase
    .from("fee_concessions")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionId,
      student_id: input.student_id,
      fee_head_id: input.fee_head_id,
      concession_type: input.concession_type,
      value: input.value,
      reason: input.reason,
      approved_by: auth.profile.id,
      is_active: input.is_active,
    })
    .select(
      "id, school_id, academic_session_id, student_id, fee_head_id, concession_type, value, reason, approved_by, is_active, created_at"
    )
    .single<FeeConcessionRecord>();

  if (insertError || !inserted) {
    return NextResponse.json(
      {
        error: `Failed to save concession: ${
          insertError?.message ?? "Unknown error"
        }`,
      },
      { status: 500 }
    );
  }

  let recalculatedDues = 0;
  let recalcWarning: string | null = null;
  if (input.applyToUnpaidDues) {
    const syncRes = await recalculateStudentUnpaidDues(
      auth.supabase,
      schoolId,
      sessionId,
      input.student_id
    );
    recalculatedDues = syncRes.updatedCount;
    recalcWarning = syncRes.error;
  }

  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "FEE_CONCESSION_SAVED",
    entity_type: "fee_concession",
    details: {
      concession_id: inserted.id,
      student_id: studentRes.data.id,
      admission_no: studentRes.data.admission_no,
      student_name: studentRes.data.full_name,
      fee_head_name: headRes.data?.name ?? "All Heads",
      concession_type: inserted.concession_type,
      value: Number(inserted.value),
      reason: inserted.reason,
      recalculated_unpaid_dues: recalculatedDues,
    },
  });

  return NextResponse.json(
    {
      concession: { ...inserted, value: Number(inserted.value) },
      recalculatedDues,
      ...(recalcWarning ? { recalcWarning } : {}),
      ...(auditError ? { auditWarning: auditError.message } : {}),
    },
    { status: 201 }
  );
}
