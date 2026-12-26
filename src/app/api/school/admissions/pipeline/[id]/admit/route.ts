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
    rawBody = {};
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;
  const feeAmount = Math.max(0, Number(body.admission_fee_amount ?? 0) || 0);
  const paymentMode =
    String(body.payment_mode ?? "cash").trim().toLowerCase() || "cash";
  const extraNotes = String(body.notes ?? "").trim().slice(0, 500) || null;
  const schoolId = auth.school.id;

  const { data: app, error: fetchErr } = await auth.supabase
    .from("admission_applications")
    .select("id, reg_no, stage, student_name, notes, admission_receipt_no")
    .eq("id", id)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      reg_no: string;
      stage: string;
      student_name: string;
      notes: string | null;
      admission_receipt_no: string | null;
    }>();

  if (fetchErr || !app) {
    return NextResponse.json({ error: "Application not found." }, { status: 404 });
  }
  if (app.stage === "enrolled") {
    return NextResponse.json(
      { error: "Application is already enrolled." },
      { status: 400 }
    );
  }
  if (app.stage === "rejected" || app.stage === "cancelled") {
    return NextResponse.json(
      { error: "Cannot admit a rejected or cancelled application." },
      { status: 400 }
    );
  }

  const year = new Date().getFullYear();
  let admReceiptNo = app.admission_receipt_no;
  if (feeAmount > 0 && !admReceiptNo) {
    const stem = `ADMF-${year}-`;
    const { data: existingReceipts } = await auth.supabase
      .from("admission_applications")
      .select("admission_receipt_no")
      .eq("school_id", schoolId)
      .ilike("admission_receipt_no", `${stem}%`)
      .returns<{ admission_receipt_no: string | null }[]>();
    let maxNum = 0;
    for (const r of existingReceipts ?? []) {
      const n = Number.parseInt(String(r.admission_receipt_no ?? "").slice(stem.length), 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
    admReceiptNo = `${stem}${String(maxNum + 1).padStart(3, "0")}`;
  }

  const combinedNotes = extraNotes
    ? app.notes
      ? `${app.notes}\n${extraNotes}`
      : extraNotes
    : app.notes;

  const { data: updated, error: updateErr } = await auth.supabase
    .from("admission_applications")
    .update({
      stage: "admitted",
      admission_fee_amount: feeAmount,
      admission_receipt_no: admReceiptNo,
      payment_mode: paymentMode,
      notes: combinedNotes,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("school_id", schoolId)
    .select(
      "id, reg_no, stage, student_name, admission_fee_amount, admission_receipt_no, payment_mode, notes, updated_at"
    )
    .single();

  if (updateErr || !updated) {
    return NextResponse.json(
      { error: `Failed to mark admitted: ${updateErr?.message ?? "Unknown error"}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "ADMISSION_MARKED_ADMITTED",
    entity_type: "admission_application",
    details: {
      application_id: id,
      reg_no: app.reg_no,
      student_name: app.student_name,
      admission_fee_amount: feeAmount,
      admission_receipt_no: admReceiptNo,
    },
  });

  return NextResponse.json({ application: updated }, { status: 200 });
}
