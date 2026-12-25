import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { roundCurrency } from "@/lib/fees/calc";
import { getRemainingReversibleBreakdown } from "@/lib/fees/family-policy";
import { isValidUuid } from "@/lib/super-admin/validation";
import {
  isSinglePaymentMode,
  type FeeAllocationBreakdown,
  type FeeRefundAllocationLog,
} from "@/types/fees";

export async function POST(request: Request) {
  // Strictly school_admin only (403 for accountants / other roles).
  const auth = await requireSchoolUser(["school_admin"]);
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
  const transactionId = String(body.transaction_id ?? "").trim();
  const refundAmount = roundCurrency(Number(body.refund_amount));
  const refundModeRaw = String(body.refund_mode ?? "cash").trim().toLowerCase();
  const referenceNo = String(body.reference_no ?? "").trim().slice(0, 100) || null;
  const reason = String(body.reason ?? "").trim().slice(0, 300);

  if (!isValidUuid(transactionId)) {
    return NextResponse.json(
      { error: "Valid transaction_id is required." },
      { status: 400 }
    );
  }
  if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
    return NextResponse.json(
      { error: "Refund amount must be greater than ₹0." },
      { status: 400 }
    );
  }
  if (!isSinglePaymentMode(refundModeRaw)) {
    return NextResponse.json(
      {
        error:
          "refund_mode must be one of: cash, upi, online, bank_transfer, cheque, card.",
      },
      { status: 400 }
    );
  }
  if (reason.length < 3) {
    return NextResponse.json(
      { error: "Refund reason must be at least 3 characters." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const supabaseAdmin = createAdminClient();

  const { data: tx, error: txErr } = await supabaseAdmin
    .from("fee_transactions")
    .select(
      "id, school_id, student_id, family_id, receipt_no, total_amount, refunded_amount, old_arrears_paid, current_fee_paid, late_fee, gst_amount, status, allocation_breakdown"
    )
    .eq("id", transactionId)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      school_id: string;
      student_id: string;
      family_id: string | null;
      receipt_no: string;
      total_amount: number;
      refunded_amount: number;
      old_arrears_paid: number;
      current_fee_paid: number;
      late_fee: number;
      gst_amount: number;
      status: string;
      allocation_breakdown: FeeAllocationBreakdown | null;
    }>();

  if (txErr) {
    return NextResponse.json(
      { error: `Failed to fetch receipt: ${txErr.message}` },
      { status: 500 }
    );
  }
  if (!tx) {
    return NextResponse.json(
      { error: "Receipt not found in this school." },
      { status: 404 }
    );
  }
  if (tx.status === "cancelled") {
    return NextResponse.json(
      { error: `Cannot refund a cancelled receipt (${tx.receipt_no}).` },
      { status: 400 }
    );
  }
  if (tx.status === "refunded") {
    return NextResponse.json(
      { error: `Receipt ${tx.receipt_no} is already fully refunded.` },
      { status: 400 }
    );
  }

  const totalAmount = roundCurrency(Number(tx.total_amount) || 0);
  const alreadyRefunded = roundCurrency(Number(tx.refunded_amount) || 0);
  const maxRefundable = Math.max(0, roundCurrency(totalAmount - alreadyRefunded));

  if (refundAmount > maxRefundable + 0.005) {
    return NextResponse.json(
      {
        error: `Refund amount (₹${refundAmount}) exceeds remaining refundable balance (₹${maxRefundable}).`,
      },
      { status: 400 }
    );
  }

  const newRefundedTotal = Math.min(
    totalAmount,
    roundCurrency(alreadyRefunded + refundAmount)
  );
  const isFullRefund = newRefundedTotal >= totalAmount - 0.005;
  const nextStatus = isFullRefund ? "refunded" : "partially_refunded";

  // Load fee_transaction_items for accurate due reversal
  const { data: txItems, error: txItemsErr } = await supabaseAdmin
    .from("fee_transaction_items")
    .select("due_id, allocated_amount")
    .eq("school_id", schoolId)
    .eq("transaction_id", transactionId)
    .order("created_at", { ascending: false })
    .returns<{ due_id: string; allocated_amount: number }[]>();

  if (txItemsErr) {
    return NextResponse.json(
      { error: `Failed to fetch receipt allocations: ${txItemsErr.message}` },
      { status: 500 }
    );
  }

  const breakdown: FeeAllocationBreakdown =
    tx.allocation_breakdown && typeof tx.allocation_breakdown === "object"
      ? { ...tx.allocation_breakdown }
      : {};
  const priorRefundLogs: FeeRefundAllocationLog[] = Array.isArray(breakdown.refunds)
    ? [...breakdown.refunds]
    : [];

  const origOldArrears = roundCurrency(Number(tx.old_arrears_paid) || 0);
  const origCurrentFee = roundCurrency(
    Number(tx.current_fee_paid) > 0
      ? Number(tx.current_fee_paid)
      : (txItems ?? []).reduce((s, it) => s + Number(it.allocated_amount), 0)
  );

  const { remainingOldArrears, remainingItems } = getRemainingReversibleBreakdown({
    oldArrearsPaid: origOldArrears,
    currentFeePaid: origCurrentFee,
    items: (txItems ?? []).map((it) => ({
      due_id: it.due_id,
      allocated_amount: Number(it.allocated_amount) || 0,
    })),
    priorRefundLogs,
  });

  // Compute how much to reverse from student_fee_dues (reverse-FIFO) and then old_arrears_paid
  const origTotalPrincipal = roundCurrency(origOldArrears + origCurrentFee);
  let targetPrincipalToReverse = 0;
  if (isFullRefund) {
    const itemsRemTotal = remainingItems.reduce((s, i) => s + i.remaining, 0);
    targetPrincipalToReverse = roundCurrency(remainingOldArrears + itemsRemTotal);
  } else if (origTotalPrincipal > 0 && totalAmount > 0) {
    // Proportional if receipt also had late_fee/gst, capped at remaining principal
    const ratio = Math.min(1, origTotalPrincipal / totalAmount);
    const desired = roundCurrency(refundAmount * ratio);
    const itemsRemTotal = remainingItems.reduce((s, i) => s + i.remaining, 0);
    targetPrincipalToReverse = Math.min(
      desired,
      roundCurrency(remainingOldArrears + itemsRemTotal)
    );
  }

  let remToReverse = targetPrincipalToReverse;
  const itemsReversed: { due_id: string; amount: number }[] = [];
  let currentFeeReversed = 0;

  // Reverse current session dues first (reverse-FIFO preserves FIFO principle!)
  for (const remIt of remainingItems) {
    if (remToReverse <= 0.004) break;
    const take = roundCurrency(Math.min(remToReverse, remIt.remaining));
    if (take <= 0) continue;
    itemsReversed.push({ due_id: remIt.due_id, amount: take });
    currentFeeReversed = roundCurrency(currentFeeReversed + take);
    remToReverse = roundCurrency(Math.max(0, remToReverse - take));
  }

  // Remaining principal reversal comes out of old_arrears_paid
  const oldArrearsReversed = roundCurrency(
    Math.min(remToReverse, remainingOldArrears)
  );

  // 1. Insert fee_refunds row
  const { data: insertedRefund, error: refInsErr } = await supabaseAdmin
    .from("fee_refunds")
    .insert({
      school_id: schoolId,
      transaction_id: transactionId,
      family_id: tx.family_id,
      student_id: tx.student_id,
      refund_amount: refundAmount,
      refund_mode: refundModeRaw,
      reference_no: referenceNo,
      reason,
      refunded_by: auth.profile.id,
    })
    .select(
      "id, school_id, transaction_id, family_id, student_id, refund_amount, refund_mode, reference_no, reason, refunded_by, created_at"
    )
    .single<{
      id: string;
      school_id: string;
      transaction_id: string;
      family_id: string | null;
      student_id: string | null;
      refund_amount: number;
      refund_mode: string;
      reference_no: string | null;
      reason: string;
      refunded_by: string | null;
      created_at: string;
    }>();

  if (refInsErr || !insertedRefund) {
    return NextResponse.json(
      {
        error: `Failed to record refund: ${refInsErr?.message ?? "Unknown error"}`,
      },
      { status: 500 }
    );
  }

  // 2. Reverse linked student_fee_dues rows
  for (const rev of itemsReversed) {
    const { data: due } = await supabaseAdmin
      .from("student_fee_dues")
      .select("id, net_amount, base_amount, concession_amount, paid_amount, status")
      .eq("id", rev.due_id)
      .eq("school_id", schoolId)
      .maybeSingle<{
        id: string;
        net_amount: number | null;
        base_amount: number;
        concession_amount: number;
        paid_amount: number;
        status: string;
      }>();
    if (!due) continue;
    const net =
      due.net_amount !== null && due.net_amount !== undefined
        ? Number(due.net_amount)
        : roundCurrency(Number(due.base_amount) - Number(due.concession_amount));
    const nextPaid = Math.max(0, roundCurrency(Number(due.paid_amount) - rev.amount));
    const nextDueStatus =
      due.status === "waived"
        ? "waived"
        : nextPaid >= net - 0.005
          ? "paid"
          : nextPaid > 0
            ? "partial"
            : "unpaid";

    await supabaseAdmin
      .from("student_fee_dues")
      .update({
        paid_amount: nextPaid,
        status: nextDueStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", due.id)
      .eq("school_id", schoolId);
  }

  // 3. Reverse families.old_arrears_paid if applicable
  if (oldArrearsReversed > 0 && tx.family_id) {
    const { data: fam } = await supabaseAdmin
      .from("families")
      .select("old_arrears_paid")
      .eq("id", tx.family_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ old_arrears_paid: number }>();
    if (fam) {
      const nextOldPaid = Math.max(
        0,
        roundCurrency(Number(fam.old_arrears_paid || 0) - oldArrearsReversed)
      );
      await supabaseAdmin
        .from("families")
        .update({ old_arrears_paid: nextOldPaid })
        .eq("id", tx.family_id)
        .eq("school_id", schoolId);
    }
  }

  // 4. Update fee_transactions refunded_amount, status & allocation_breakdown.refunds
  const nextRefundLog: FeeRefundAllocationLog = {
    refund_id: insertedRefund.id,
    amount: refundAmount,
    refund_mode: refundModeRaw,
    old_arrears_reversed: oldArrearsReversed,
    current_fee_reversed: currentFeeReversed,
    items_reversed: itemsReversed,
    created_at: insertedRefund.created_at,
  };
  const updatedBreakdown: FeeAllocationBreakdown = {
    ...breakdown,
    refunds: [...priorRefundLogs, nextRefundLog],
  };

  const { error: txUpdErr } = await supabaseAdmin
    .from("fee_transactions")
    .update({
      refunded_amount: newRefundedTotal,
      status: nextStatus,
      allocation_breakdown: updatedBreakdown,
    })
    .eq("id", transactionId)
    .eq("school_id", schoolId);

  if (txUpdErr) {
    return NextResponse.json(
      {
        error: `Refund recorded, but failed to update receipt status: ${txUpdErr.message}`,
      },
      { status: 500 }
    );
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "FEE_REFUNDED",
    entity_type: "fee_refund",
    details: {
      refund_id: insertedRefund.id,
      transaction_id: transactionId,
      receipt_no: tx.receipt_no,
      family_id: tx.family_id,
      student_id: tx.student_id,
      refund_amount: refundAmount,
      refund_mode: refundModeRaw,
      reference_no: referenceNo,
      reason,
      old_arrears_reversed: oldArrearsReversed,
      current_fee_reversed: currentFeeReversed,
      new_refunded_total: newRefundedTotal,
      new_status: nextStatus,
    },
  });

  return NextResponse.json(
    {
      refund: { ...insertedRefund, refund_amount: Number(insertedRefund.refund_amount) },
      transaction_id: transactionId,
      receipt_no: tx.receipt_no,
      refunded_amount: newRefundedTotal,
      status: nextStatus,
      old_arrears_reversed: oldArrearsReversed,
      current_fee_reversed: currentFeeReversed,
    },
    { status: 201 }
  );
}
