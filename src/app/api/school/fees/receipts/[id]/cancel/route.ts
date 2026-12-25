import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { roundCurrency } from "@/lib/fees/calc";
import { isValidUuid } from "@/lib/super-admin/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  // Strictly school_admin only (403 for accountants / other roles).
  const auth = await requireSchoolUser(["school_admin"]);
  if (!auth.authorized) return auth.response;

  const { id: transactionId } = await context.params;
  if (!isValidUuid(transactionId)) {
    return NextResponse.json({ error: "Invalid receipt ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const reason = String((rawBody as Record<string, unknown>)?.reason ?? "").trim();
  if (reason.length < 3 || reason.length > 300) {
    return NextResponse.json(
      { error: "Cancellation reason must be between 3 and 300 characters." },
      { status: 400 }
    );
  }

  const supabaseAdmin = createAdminClient();
  const schoolId = auth.school.id;

  // Guard: inspect existing receipt so we don't double-reverse refunded receipts
  // and so we also reverse families.old_arrears_paid cleanly for family FIFO receipts.
  const { data: tx, error: txErr } = await supabaseAdmin
    .from("fee_transactions")
    .select("id, receipt_no, family_id, old_arrears_paid, refunded_amount, status")
    .eq("id", transactionId)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      receipt_no: string;
      family_id: string | null;
      old_arrears_paid: number;
      refunded_amount: number;
      status: string;
    }>();

  if (txErr) {
    return NextResponse.json(
      { error: `Failed to verify receipt: ${txErr.message}` },
      { status: 500 }
    );
  }
  if (!tx) {
    return NextResponse.json({ error: "Receipt not found." }, { status: 404 });
  }
  if (tx.status === "cancelled") {
    return NextResponse.json(
      { error: `Receipt ${tx.receipt_no} is already cancelled.` },
      { status: 400 }
    );
  }
  if (
    Number(tx.refunded_amount || 0) > 0 ||
    tx.status === "partially_refunded" ||
    tx.status === "refunded"
  ) {
    return NextResponse.json(
      {
        error: `Receipt ${tx.receipt_no} already has a refund issued (₹${tx.refunded_amount}). Issue a refund for any remaining balance instead of cancelling.`,
      },
      { status: 400 }
    );
  }

  const { data, error: rpcError } = await supabaseAdmin.rpc(
    "cancel_fee_receipt",
    {
      p_school_id: schoolId,
      p_transaction_id: transactionId,
      p_cancelled_by: auth.profile.id,
      p_reason: reason,
    }
  );

  if (rpcError) {
    return NextResponse.json(
      { error: rpcError.message || "Failed to cancel receipt." },
      { status: 400 }
    );
  }

  // Reverse family old_arrears_paid if this receipt cleared old arrears
  const oldArrearsPaid = roundCurrency(Number(tx.old_arrears_paid || 0));
  if (oldArrearsPaid > 0 && tx.family_id) {
    const { data: fam } = await supabaseAdmin
      .from("families")
      .select("old_arrears_paid")
      .eq("id", tx.family_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ old_arrears_paid: number }>();
    if (fam) {
      const nextOldPaid = Math.max(
        0,
        roundCurrency(Number(fam.old_arrears_paid || 0) - oldArrearsPaid)
      );
      await supabaseAdmin
        .from("families")
        .update({ old_arrears_paid: nextOldPaid })
        .eq("id", tx.family_id)
        .eq("school_id", schoolId);
    }
  }

  return NextResponse.json(
    {
      success: true,
      transaction_id: transactionId,
      status: "cancelled",
      old_arrears_reversed: oldArrearsPaid,
      result: data ?? null,
    },
    { status: 200 }
  );
}
