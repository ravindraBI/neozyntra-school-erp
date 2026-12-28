import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { roundCurrency } from "@/lib/fees/calc";
import {
  normalizePhysicalSlipNo,
  resolvePaymentSplit,
} from "@/lib/fees/family-policy";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  isPaymentMode,
  normalizeFeePolicyConfig,
  type FeeAllocationBreakdown,
  type FeePolicyConfig,
} from "@/types/fees";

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
  const rawMutationId =
    request.headers.get("X-Client-Mutation-Id") ??
    (body.client_mutation_id ? String(body.client_mutation_id) : "");
  const clientMutationId = rawMutationId.trim().slice(0, 80) || null;
  const studentId = String(body.student_id ?? "").trim();
  const paymentDate = String(body.payment_date ?? "").trim() || getTodayDateString();
  const paymentModeRaw = String(body.payment_mode ?? "cash").trim().toLowerCase();
  const referenceNo = String(body.reference_no ?? "").trim() || null;
  const remarks = String(body.remarks ?? "").trim() || null;
  const physicalSlipNo = normalizePhysicalSlipNo(body.physical_slip_no);
  const installmentLabel = String(body.installment_label ?? "").trim().slice(0, 80) || null;
  const lateFee = Math.max(0, roundCurrency(Number(body.late_fee ?? 0) || 0));
  const gstAmount = Math.max(0, roundCurrency(Number(body.gst_amount ?? 0) || 0));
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
  if (!isPaymentMode(paymentModeRaw)) {
    return NextResponse.json(
      {
        error:
          "payment_mode must be one of: cash, upi, online, bank_transfer, cheque, card, split.",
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
  let itemsTotal = 0;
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
    itemsTotal = roundCurrency(itemsTotal + amount);
    sanitizedItems.push({ due_id: dueId, amount });
  }

  const grandTotal = roundCurrency(itemsTotal + lateFee + gstAmount);
  const splitRes = resolvePaymentSplit({
    paymentMode: paymentModeRaw,
    totalAmount: grandTotal,
    cashAmount:
      body.cash_amount !== undefined ? Number(body.cash_amount) : undefined,
    onlineAmount:
      body.online_amount !== undefined ? Number(body.online_amount) : undefined,
  });
  if (!splitRes.ok) {
    return NextResponse.json({ error: splitRes.error }, { status: 400 });
  }
  const { paymentMode, cashAmount, onlineAmount } = splitRes.data;

  const schoolId = auth.school.id;
  const [sessionRes, settingsRes] = await Promise.all([
    resolveSchoolSession(
      auth.supabase,
      schoolId,
      body.academic_session_id ? String(body.academic_session_id) : null
    ),
    auth.supabase
      .from("school_settings")
      .select("fee_config")
      .eq("school_id", schoolId)
      .maybeSingle<{ fee_config: Record<string, unknown> | null }>(),
  ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }

  const feeConfig: FeePolicyConfig = normalizeFeePolicyConfig(
    settingsRes.data?.fee_config
  );
  if (feeConfig.requirePhysicalSlipNo && !physicalSlipNo) {
    return NextResponse.json(
      {
        error:
          "Physical Slip No. is required by your school's Fee Policy settings.",
      },
      { status: 400 }
    );
  }

  const supabaseAdmin = createAdminClient();

  // Client-UUID Idempotency Guard (prevents duplicate receipts on offline retry)
  if (clientMutationId) {
    const { data: existingTx } = await supabaseAdmin
      .from("fee_transactions")
      .select(
        "id, receipt_no, physical_slip_no, total_amount, cash_amount, online_amount, late_fee, gst_amount"
      )
      .eq("school_id", schoolId)
      .eq("allocation_breakdown->>client_mutation_id", clientMutationId)
      .limit(1)
      .maybeSingle<{
        id: string;
        receipt_no: string;
        physical_slip_no: string | null;
        total_amount: number;
        cash_amount: number;
        online_amount: number;
        late_fee: number;
        gst_amount: number;
      }>();

    if (existingTx) {
      return NextResponse.json(
        {
          transaction_id: existingTx.id,
          receipt_no: existingTx.receipt_no,
          physical_slip_no: existingTx.physical_slip_no,
          total_amount: Number(existingTx.total_amount),
          cash_amount: Number(existingTx.cash_amount),
          online_amount: Number(existingTx.online_amount),
          late_fee: Number(existingTx.late_fee),
          gst_amount: Number(existingTx.gst_amount),
          deduplicated: true,
        },
        { status: 200 }
      );
    }
  }

  // Duplicate Physical Slip No. Guard
  if (physicalSlipNo) {
    const { data: dupTx, error: dupErr } = await supabaseAdmin
      .from("fee_transactions")
      .select("id, receipt_no, payment_date, physical_slip_no")
      .eq("school_id", schoolId)
      .neq("status", "cancelled")
      .ilike("physical_slip_no", physicalSlipNo)
      .limit(1)
      .maybeSingle<{
        id: string;
        receipt_no: string;
        payment_date: string;
        physical_slip_no: string;
      }>();

    if (dupErr) {
      return NextResponse.json(
        { error: `Failed to verify slip uniqueness: ${dupErr.message}` },
        { status: 500 }
      );
    }
    if (dupTx) {
      return NextResponse.json(
        {
          error: `Duplicate Physical Slip No "${physicalSlipNo}" already used on receipt ${dupTx.receipt_no} (${dupTx.payment_date}).`,
          existing: dupTx,
        },
        { status: 409 }
      );
    }
  }

  // Standard single-mode without late_fee/gst: use atomic RPC + enrich metadata
  if (paymentMode !== "split" && lateFee === 0 && gstAmount === 0) {
    const { data, error: rpcError } = await supabaseAdmin.rpc(
      "collect_fee_payment",
      {
        p_school_id: schoolId,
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

    const total = Number(resultRow.total_amount ?? itemsTotal);
    const { error: enrichErr } = await supabaseAdmin
      .from("fee_transactions")
      .update({
        cash_amount: cashAmount,
        online_amount: onlineAmount,
        old_arrears_paid: 0,
        current_fee_paid: total,
        physical_slip_no: physicalSlipNo,
        installment_label: installmentLabel,
        late_fee: 0,
        gst_amount: 0,
        ...(clientMutationId
          ? {
              allocation_breakdown: {
                type: "single",
                client_mutation_id: clientMutationId,
                current_fee_paid: total,
              },
            }
          : {}),
      })
      .eq("id", resultRow.transaction_id)
      .eq("school_id", schoolId);

    if (enrichErr?.code === "23505" && physicalSlipNo) {
      return NextResponse.json(
        {
          error: `Duplicate Physical Slip No "${physicalSlipNo}" conflicts with another active receipt.`,
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        transaction_id: resultRow.transaction_id,
        receipt_no: resultRow.receipt_no,
        physical_slip_no: physicalSlipNo,
        total_amount: total,
        cash_amount: cashAmount,
        online_amount: onlineAmount,
        late_fee: 0,
        gst_amount: 0,
      },
      { status: 201 }
    );
  }

  // Split / Late Fee / GST path: validate student + dues and write atomically with rollback
  const [studentRes, duesRes, headsRes] = await Promise.all([
    supabaseAdmin
      .from("students")
      .select("id, family_id, full_name, admission_no, scholar_no")
      .eq("id", studentId)
      .eq("school_id", schoolId)
      .maybeSingle<{
        id: string;
        family_id: string | null;
        full_name: string;
        admission_no: string;
        scholar_no: string | null;
      }>(),
    supabaseAdmin
      .from("student_fee_dues")
      .select(
        "id, fee_head_id, billing_period, base_amount, concession_amount, net_amount, paid_amount, status"
      )
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionRes.session.id)
      .eq("student_id", studentId)
      .in(
        "id",
        sanitizedItems.map((i) => i.due_id)
      )
      .returns<
        {
          id: string;
          fee_head_id: string;
          billing_period: string;
          base_amount: number;
          concession_amount: number;
          net_amount: number | null;
          paid_amount: number;
          status: string;
        }[]
      >(),
    supabaseAdmin
      .from("fee_heads")
      .select("id, name")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string }[]>(),
  ]);

  if (!studentRes.data) {
    return NextResponse.json(
      { error: "Student not found in this school." },
      { status: 404 }
    );
  }

  const dueMap = new Map((duesRes.data ?? []).map((d) => [d.id, d]));
  const headMap = new Map((headsRes.data ?? []).map((h) => [h.id, h.name]));

  const breakdownItems: NonNullable<FeeAllocationBreakdown["items"]> = [];
  for (const it of sanitizedItems) {
    const due = dueMap.get(it.due_id);
    if (!due) {
      return NextResponse.json(
        { error: "One or more selected dues do not belong to this student/session." },
        { status: 400 }
      );
    }
    if (due.status === "waived") {
      return NextResponse.json(
        { error: `Cannot collect payment against waived due (${due.billing_period}).` },
        { status: 400 }
      );
    }
    const net =
      due.net_amount !== null && due.net_amount !== undefined
        ? Number(due.net_amount)
        : roundCurrency(Number(due.base_amount) - Number(due.concession_amount));
    const paid = Number(due.paid_amount) || 0;
    const rem = Math.max(0, roundCurrency(net - paid));
    if (it.amount > rem + 0.005) {
      return NextResponse.json(
        {
          error: `Payment amount (₹${it.amount}) exceeds pending balance (₹${rem}) for ${due.billing_period}.`,
        },
        { status: 400 }
      );
    }
    const newPaid = roundCurrency(paid + it.amount);
    const newStatus =
      newPaid >= net - 0.005 ? "paid" : newPaid > 0 ? "partial" : "unpaid";

    breakdownItems.push({
      due_id: due.id,
      student_id: studentId,
      student_name: studentRes.data.full_name,
      admission_no: studentRes.data.admission_no,
      scholar_no: studentRes.data.scholar_no,
      class_label: "—",
      fee_head_name: headMap.get(due.fee_head_id) ?? "Fee",
      billing_period: due.billing_period,
      allocated_amount: it.amount,
      previous_paid: paid,
      new_paid: newPaid,
      new_status: newStatus,
    });
  }

  const { data: receiptNo, error: seqErr } = await supabaseAdmin.rpc(
    "generate_next_receipt_no",
    { p_school_id: schoolId }
  );
  if (seqErr || !receiptNo || typeof receiptNo !== "string") {
    return NextResponse.json(
      { error: `Failed to generate receipt number: ${seqErr?.message ?? "Unknown"}` },
      { status: 500 }
    );
  }

  const allocationBreakdown: FeeAllocationBreakdown & {
    client_mutation_id?: string | null;
  } = {
    type: "single",
    old_arrears_paid: 0,
    current_fee_paid: itemsTotal,
    late_fee: lateFee,
    gst_amount: gstAmount,
    installment_label: installmentLabel,
    items: breakdownItems,
    refunds: [],
    ...(clientMutationId ? { client_mutation_id: clientMutationId } : {}),
  };

  const { data: insertedTx, error: txErr } = await supabaseAdmin
    .from("fee_transactions")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionRes.session.id,
      student_id: studentId,
      family_id: studentRes.data.family_id,
      receipt_no: receiptNo,
      payment_date: paymentDate,
      total_amount: grandTotal,
      payment_mode: paymentMode,
      cash_amount: cashAmount,
      online_amount: onlineAmount,
      late_fee: lateFee,
      gst_amount: gstAmount,
      old_arrears_paid: 0,
      current_fee_paid: itemsTotal,
      physical_slip_no: physicalSlipNo,
      installment_label: installmentLabel,
      reference_no: referenceNo,
      remarks,
      collected_by: auth.profile.id,
      status: "completed",
      refunded_amount: 0,
      allocation_breakdown: allocationBreakdown,
    })
    .select("id, receipt_no")
    .single<{ id: string; receipt_no: string }>();

  if (txErr || !insertedTx) {
    if (txErr?.code === "23505" && physicalSlipNo) {
      return NextResponse.json(
        {
          error: `Duplicate Physical Slip No "${physicalSlipNo}" is already used on another active receipt.`,
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: `Failed to record receipt: ${txErr?.message ?? "Unknown"}` },
      { status: 500 }
    );
  }

  const applied: { id: string; prevPaid: number; prevStatus: string }[] = [];
  try {
    const { error: itemErr } = await supabaseAdmin
      .from("fee_transaction_items")
      .insert(
        sanitizedItems.map((it) => ({
          school_id: schoolId,
          transaction_id: insertedTx.id,
          due_id: it.due_id,
          allocated_amount: it.amount,
        }))
      );
    if (itemErr) throw new Error(itemErr.message);

    for (const b of breakdownItems) {
      const prevDue = dueMap.get(b.due_id)!;
      const { error: updErr } = await supabaseAdmin
        .from("student_fee_dues")
        .update({
          paid_amount: b.new_paid,
          status: b.new_status,
          updated_at: new Date().toISOString(),
        })
        .eq("id", b.due_id)
        .eq("school_id", schoolId);
      if (updErr) throw new Error(updErr.message);
      applied.push({
        id: b.due_id,
        prevPaid: b.previous_paid ?? 0,
        prevStatus: prevDue.status,
      });
    }
  } catch (err) {
    for (const a of applied) {
      await supabaseAdmin
        .from("student_fee_dues")
        .update({
          paid_amount: a.prevPaid,
          status: a.prevStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", a.id)
        .eq("school_id", schoolId);
    }
    await supabaseAdmin
      .from("fee_transactions")
      .delete()
      .eq("id", insertedTx.id)
      .eq("school_id", schoolId);
    return NextResponse.json(
      {
        error: `Failed while updating dues: ${
          err instanceof Error ? err.message : "Unknown"
        }`,
      },
      { status: 500 }
    );
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "FEE_COLLECTED",
    entity_type: "fee_transaction",
    details: {
      transaction_id: insertedTx.id,
      receipt_no: insertedTx.receipt_no,
      physical_slip_no: physicalSlipNo,
      student_id: studentId,
      total_amount: grandTotal,
      cash_amount: cashAmount,
      online_amount: onlineAmount,
      late_fee: lateFee,
      gst_amount: gstAmount,
      payment_mode: paymentMode,
    },
  });

  return NextResponse.json(
    {
      transaction_id: insertedTx.id,
      receipt_no: insertedTx.receipt_no,
      physical_slip_no: physicalSlipNo,
      total_amount: grandTotal,
      cash_amount: cashAmount,
      online_amount: onlineAmount,
      late_fee: lateFee,
      gst_amount: gstAmount,
    },
    { status: 201 }
  );
}
