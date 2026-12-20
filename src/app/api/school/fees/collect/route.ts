import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { roundCurrency } from "@/lib/fees/calc";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import { isPaymentMode } from "@/types/fees";

const FEE_ROLES = ["school_admin", "accountant"] as const;

interface CollectRpcResult {
  transaction_id?: string;
  receipt_no?: string;
  total_amount?: number | string;
}

export async function POST(request: Request) {
  // Always verify role + active subscription via session cookies BEFORE touching supabaseAdmin.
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

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const studentId = String(body.student_id ?? "").trim();
  const paymentDate = String(body.payment_date ?? "").trim() || getTodayDateString();
  const paymentMode = String(body.payment_mode ?? "cash").trim().toLowerCase();
  const referenceNo = String(body.reference_no ?? "").trim() || null;
  const remarks = String(body.remarks ?? "").trim() || null;
  const rawItems = Array.isArray(body.items) ? body.items : [];

  if (!isValidUuid(studentId)) {
    return NextResponse.json(
      { error: "Valid student_id is required." },
      { status: 400 }
    );
  }
  if (!isValidIsoDate(paymentDate)) {
    return NextResponse.json(
      { error: "payment_date must be a valid YYYY-MM-DD date." },
      { status: 400 }
    );
  }
  if (!isPaymentMode(paymentMode)) {
    return NextResponse.json(
      {
        error:
          "payment_mode must be one of: cash, upi, bank_transfer, cheque, card, online.",
      },
      { status: 400 }
    );
  }
  if (rawItems.length === 0) {
    return NextResponse.json(
      { error: "Select at least one pending fee due to collect." },
      { status: 400 }
    );
  }

  const sanitizedItems: { due_id: string; amount: number }[] = [];
  const seenDueIds = new Set<string>();
  for (const item of rawItems) {
    if (!item || typeof item !== "object") {
      return NextResponse.json({ error: "Invalid payment item." }, { status: 400 });
    }
    const dueId = String((item as Record<string, unknown>).due_id ?? "").trim();
    const amount = roundCurrency(
      Number((item as Record<string, unknown>).amount)
    );
    if (!isValidUuid(dueId)) {
      return NextResponse.json({ error: "Invalid due_id in items." }, { status: 400 });
    }
    if (seenDueIds.has(dueId)) {
      return NextResponse.json(
        { error: "Duplicate fee due detected in payment request." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: "Every payment item amount must be greater than 0." },
        { status: 400 }
      );
    }
    seenDueIds.add(dueId);
    sanitizedItems.push({ due_id: dueId, amount });
  }

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    auth.school.id,
    body.academic_session_id ? String(body.academic_session_id) : null
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }

  // Derive school_id and collected_by strictly from verified server session.
  const supabaseAdmin = createAdminClient();
  const { data, error: rpcError } = await supabaseAdmin.rpc(
    "collect_fee_payment",
    {
      p_school_id: auth.school.id,
      p_academic_session_id: sessionRes.session.id,
      p_student_id: studentId,
      p_payment_date: paymentDate,
      p_payment_mode: paymentMode,
      p_reference_no: referenceNo,
      p_remarks: remarks,
      p_collected_by: auth.profile.id,
      p_items: sanitizedItems,
    }
  );

  if (rpcError) {
    return NextResponse.json(
      { error: rpcError.message || "Fee collection validation failed." },
      { status: 400 }
    );
  }

  const resultRow = (Array.isArray(data) ? data[0] : data) as
    | CollectRpcResult
    | null
    | undefined;

  if (!resultRow?.transaction_id || !resultRow?.receipt_no) {
    return NextResponse.json(
      { error: "Payment RPC did not return a receipt reference." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      transaction_id: resultRow.transaction_id,
      receipt_no: resultRow.receipt_no,
      total_amount: Number(resultRow.total_amount ?? 0),
    },
    { status: 201 }
  );
}
