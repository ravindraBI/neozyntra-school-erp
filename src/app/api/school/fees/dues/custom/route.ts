import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { roundCurrency } from "@/lib/fees/calc";
import { validateCustomDueCreate } from "@/lib/fees/validation";

const FEE_ROLES = ["school_admin", "accountant"] as const;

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

  const validation = validateCustomDueCreate(rawBody);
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
    auth.supabase
      .from("fee_heads")
      .select("id, name")
      .eq("id", input.fee_head_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string; name: string }>(),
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
  if (!headRes.data) {
    return NextResponse.json(
      { error: "Selected fee head does not belong to your school." },
      { status: 404 }
    );
  }

  const sessionId = sessionRes.session.id;

  // NEVER insert `net_amount` — computed automatically by PostgreSQL generated column.
  const { data: inserted, error: insertError } = await auth.supabase
    .from("student_fee_dues")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionId,
      student_id: input.student_id,
      fee_head_id: input.fee_head_id,
      billing_period: input.billing_period,
      due_date: input.due_date,
      base_amount: input.base_amount,
      concession_amount: input.concession_amount,
      paid_amount: 0,
      status: "unpaid",
      remarks: input.remarks,
    })
    .select(
      "id, school_id, academic_session_id, student_id, fee_head_id, billing_period, due_date, base_amount, concession_amount, net_amount, paid_amount, status, remarks, created_at, updated_at"
    )
    .single();

  if (insertError || !inserted) {
    const isDup = insertError?.code === "23505";
    return NextResponse.json(
      {
        error: isDup
          ? `A due for "${headRes.data.name}" (${input.billing_period}) already exists for ${studentRes.data.full_name}.`
          : `Failed to create custom due: ${insertError?.message ?? "Unknown"}`,
      },
      { status: isDup ? 409 : 500 }
    );
  }

  const netAmount =
    inserted.net_amount !== null && inserted.net_amount !== undefined
      ? Number(inserted.net_amount)
      : roundCurrency(input.base_amount - input.concession_amount);

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "CUSTOM_FEE_DUE_ADDED",
    entity_type: "student_fee_dues",
    details: {
      due_id: inserted.id,
      student_name: studentRes.data.full_name,
      admission_no: studentRes.data.admission_no,
      fee_head_name: headRes.data.name,
      billing_period: input.billing_period,
      base_amount: input.base_amount,
      concession_amount: input.concession_amount,
      net_amount: netAmount,
    },
  });

  return NextResponse.json(
    {
      due: {
        ...inserted,
        net_amount: netAmount,
      },
    },
    { status: 201 }
  );
}
