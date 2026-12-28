import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { roundCurrency } from "@/lib/fees/calc";
import {
  computeFifoAllocation,
  isTuitionFeeHead,
  normalizePhysicalSlipNo,
  pickThirdChildWaiverTarget,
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

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const rawMutationId =
    request.headers.get("X-Client-Mutation-Id") ??
    (body.client_mutation_id ? String(body.client_mutation_id) : "");
  const clientMutationId = rawMutationId.trim().slice(0, 80) || null;
  const familyId = String(body.family_id ?? "").trim();
  const paymentDate = String(body.payment_date ?? "").trim() || getTodayDateString();
  const paymentModeRaw = String(body.payment_mode ?? "cash").trim().toLowerCase();
  const physicalSlipNo = normalizePhysicalSlipNo(body.physical_slip_no);
  const installmentLabel = String(body.installment_label ?? "").trim().slice(0, 80) || null;
  const referenceNo = String(body.reference_no ?? "").trim().slice(0, 100) || null;
  const remarks = String(body.remarks ?? "").trim().slice(0, 300) || null;
  const priorityStudentIdRaw = String(body.priority_student_id ?? "").trim();
  const priorityStudentId = isValidUuid(priorityStudentIdRaw)
    ? priorityStudentIdRaw
    : null;

  const lateFee = Math.max(0, roundCurrency(Number(body.late_fee ?? 0) || 0));
  const gstAmount = Math.max(0, roundCurrency(Number(body.gst_amount ?? 0) || 0));

  if (!isValidUuid(familyId)) {
    return NextResponse.json(
      { error: "Valid family_id is required." },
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

  const splitRes = resolvePaymentSplit({
    paymentMode: paymentModeRaw,
    totalAmount:
      body.total_amount !== undefined ? Number(body.total_amount) : undefined,
    cashAmount:
      body.cash_amount !== undefined ? Number(body.cash_amount) : undefined,
    onlineAmount:
      body.online_amount !== undefined ? Number(body.online_amount) : undefined,
  });
  if (!splitRes.ok) {
    return NextResponse.json({ error: splitRes.error }, { status: 400 });
  }

  const { paymentMode, totalAmount, cashAmount, onlineAmount } = splitRes.data;
  const extrasTotal = roundCurrency(lateFee + gstAmount);
  const feeAmountForFifo = roundCurrency(totalAmount - extrasTotal);
  if (feeAmountForFifo < 0) {
    return NextResponse.json(
      {
        error:
          "Total payment must be at least equal to Late Fee + GST amount.",
      },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;

  const [sessionRes, settingsRes, familyRes] = await Promise.all([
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
    auth.supabase
      .from("families")
      .select(
        "id, family_code, father_name, primary_phone, whatsapp_number, old_fees_arrears, old_arrears_paid, concession_amount"
      )
      .eq("id", familyId)
      .eq("school_id", schoolId)
      .maybeSingle<{
        id: string;
        family_code: string;
        father_name: string;
        primary_phone: string;
        whatsapp_number: string | null;
        old_fees_arrears: number;
        old_arrears_paid: number;
        concession_amount: number;
      }>(),
  ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  if (familyRes.error || !familyRes.data) {
    return NextResponse.json(
      { error: "Family not found in this school." },
      { status: 404 }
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

  // Client-UUID Idempotency Guard (prevents duplicate family receipts on offline retry)
  if (clientMutationId) {
    const { data: existingTx } = await supabaseAdmin
      .from("fee_transactions")
      .select(
        "id, receipt_no, physical_slip_no, payment_date, payment_mode, total_amount, cash_amount, online_amount, late_fee, gst_amount, old_arrears_paid, current_fee_paid, installment_label, allocation_breakdown"
      )
      .eq("school_id", schoolId)
      .eq("allocation_breakdown->>client_mutation_id", clientMutationId)
      .limit(1)
      .maybeSingle<{
        id: string;
        receipt_no: string;
        physical_slip_no: string | null;
        payment_date: string;
        payment_mode: string;
        total_amount: number;
        cash_amount: number;
        online_amount: number;
        late_fee: number;
        gst_amount: number;
        old_arrears_paid: number;
        current_fee_paid: number;
        installment_label: string | null;
        allocation_breakdown: FeeAllocationBreakdown | null;
      }>();

    if (existingTx) {
      return NextResponse.json(
        {
          transaction_id: existingTx.id,
          receipt_no: existingTx.receipt_no,
          physical_slip_no: existingTx.physical_slip_no,
          payment_date: existingTx.payment_date,
          payment_mode: existingTx.payment_mode,
          total_amount: Number(existingTx.total_amount),
          cash_amount: Number(existingTx.cash_amount),
          online_amount: Number(existingTx.online_amount),
          late_fee: Number(existingTx.late_fee),
          gst_amount: Number(existingTx.gst_amount),
          old_arrears_paid: Number(existingTx.old_arrears_paid),
          current_fee_paid: Number(existingTx.current_fee_paid),
          installment_label: existingTx.installment_label,
          family_id: familyId,
          family_code: familyRes.data.family_code,
          father_name: familyRes.data.father_name,
          phone: familyRes.data.whatsapp_number || familyRes.data.primary_phone,
          allocation_breakdown: existingTx.allocation_breakdown,
          deduplicated: true,
        },
        { status: 200 }
      );
    }
  }

  // Duplicate Physical Slip No. Guard (case-insensitive across non-cancelled receipts)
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
        { error: `Failed to verify physical slip uniqueness: ${dupErr.message}` },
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

  const sessionId = sessionRes.session.id;
  const family = familyRes.data;

  // Load family students, enrollments, classes, fee heads, and pending dues
  const [kidsRes, classesRes, headsRes] = await Promise.all([
    supabaseAdmin
      .from("students")
      .select("id, admission_no, scholar_no, full_name, status")
      .eq("school_id", schoolId)
      .eq("family_id", familyId)
      .order("full_name", { ascending: true })
      .returns<
        {
          id: string;
          admission_no: string;
          scholar_no: string | null;
          full_name: string;
          status: string;
        }[]
      >(),
    supabaseAdmin
      .from("classes")
      .select("id, name, section, display_order")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string; section: string; display_order: number }[]>(),
    supabaseAdmin
      .from("fee_heads")
      .select("id, name, code")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string; code: string | null }[]>(),
  ]);

  const allKids = kidsRes.data ?? [];
  const activeKids = allKids.filter((k) => k.status === "active");
  if (allKids.length === 0) {
    return NextResponse.json(
      { error: "No students are linked to this family." },
      { status: 400 }
    );
  }

  const kidIds = allKids.map((k) => k.id);
  const [enrollRes, duesRes] = await Promise.all([
    supabaseAdmin
      .from("student_enrollments")
      .select("student_id, class_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .in("student_id", kidIds)
      .returns<{ student_id: string; class_id: string }[]>(),
    supabaseAdmin
      .from("student_fee_dues")
      .select(
        "id, student_id, fee_head_id, billing_period, due_date, base_amount, concession_amount, net_amount, paid_amount, status, created_at"
      )
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .in("student_id", kidIds)
      .neq("status", "waived")
      .order("due_date", { ascending: true })
      .order("created_at", { ascending: true })
      .returns<
        {
          id: string;
          student_id: string;
          fee_head_id: string;
          billing_period: string;
          due_date: string;
          base_amount: number;
          concession_amount: number;
          net_amount: number | null;
          paid_amount: number;
          status: string;
          created_at: string;
        }[]
      >(),
  ]);

  if (duesRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch pending dues: ${duesRes.error.message}` },
      { status: 500 }
    );
  }

  const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
  const headMap = new Map((headsRes.data ?? []).map((h) => [h.id, h]));
  const kidMap = new Map(allKids.map((k) => [k.id, k]));
  const enrollClassMap = new Map<string, string>();
  for (const e of enrollRes.data ?? []) {
    enrollClassMap.set(e.student_id, e.class_id);
  }

  // Respect autoWaiveThirdChild policy if enabled
  const kidStatsForPolicy = activeKids.map((st) => {
    const classId = enrollClassMap.get(st.id) ?? null;
    const cls = classId ? classMap.get(classId) : undefined;
    let tuitionTotal = 0;
    let duesTotal = 0;
    for (const d of duesRes.data ?? []) {
      if (d.student_id !== st.id) continue;
      const net =
        d.net_amount !== null && d.net_amount !== undefined
          ? Number(d.net_amount)
          : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
      duesTotal = roundCurrency(duesTotal + net);
      const head = headMap.get(d.fee_head_id);
      if (isTuitionFeeHead(head?.name, head?.code)) {
        tuitionTotal = roundCurrency(tuitionTotal + net);
      }
    }
    return {
      student_id: st.id,
      class_name: cls?.name ?? "Unassigned",
      display_order: cls?.display_order ?? 999,
      tuition_total: tuitionTotal,
      dues_total: duesTotal,
    };
  });
  const waivedKid = pickThirdChildWaiverTarget(kidStatsForPolicy, feeConfig);

  const dueStateMap = new Map<
    string,
    { id: string; net: number; paid: number; status: string }
  >();
  const pendingInputs = (duesRes.data ?? [])
    .map((d) => {
      const net =
        d.net_amount !== null && d.net_amount !== undefined
          ? Number(d.net_amount)
          : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
      const paid = Number(d.paid_amount) || 0;
      const bal = Math.max(0, roundCurrency(net - paid));
      dueStateMap.set(d.id, { id: d.id, net, paid, status: d.status });

      const st = kidMap.get(d.student_id);
      const classId = enrollClassMap.get(d.student_id) ?? null;
      const cls = classId ? classMap.get(classId) : undefined;
      const head = headMap.get(d.fee_head_id);
      const isWaivedByPolicy =
        waivedKid?.student_id === d.student_id &&
        isTuitionFeeHead(head?.name, head?.code);

      return {
        due_id: d.id,
        student_id: d.student_id,
        student_name: st?.full_name ?? "Student",
        admission_no: st?.admission_no ?? "",
        scholar_no: st?.scholar_no ?? null,
        class_name: cls?.name ?? "Unassigned",
        class_label: cls ? `${cls.name} - ${cls.section}` : "Unassigned",
        display_order: cls?.display_order ?? 999,
        fee_head_name: head?.name ?? "Fee",
        billing_period: d.billing_period,
        due_date: d.due_date,
        created_at: d.created_at,
        balance_amount: bal,
        is_waived_by_policy: isWaivedByPolicy,
      };
    })
    .filter((d) => d.balance_amount > 0.004);

  const oldArrearsTotal = Math.max(0, roundCurrency(Number(family.old_fees_arrears) || 0));
  const oldArrearsPaidBefore = Math.max(
    0,
    roundCurrency(Number(family.old_arrears_paid) || 0)
  );
  const oldArrearsPending = Math.max(
    0,
    roundCurrency(oldArrearsTotal - oldArrearsPaidBefore)
  );

  const fifo = computeFifoAllocation({
    amountForFees: feeAmountForFifo,
    oldArrearsPending,
    pendingDues: pendingInputs,
    priorityStudentId:
      priorityStudentId && kidMap.has(priorityStudentId) ? priorityStudentId : null,
  });

  // Determine primary student_id (column is NOT NULL on fee_transactions)
  const primaryStudentId =
    (priorityStudentId && kidMap.has(priorityStudentId) ? priorityStudentId : null) ??
    fifo.itemAllocations[0]?.student_id ??
    activeKids[0]?.id ??
    allKids[0].id;

  // Generate atomic receipt number
  const { data: receiptNo, error: seqErr } = await supabaseAdmin.rpc(
    "generate_next_receipt_no",
    { p_school_id: schoolId }
  );
  if (seqErr || !receiptNo || typeof receiptNo !== "string") {
    return NextResponse.json(
      {
        error: `Failed to generate receipt number: ${
          seqErr?.message ?? "Unknown error"
        }`,
      },
      { status: 500 }
    );
  }

  const breakdownItems = fifo.itemAllocations.map((it) => {
    const st = dueStateMap.get(it.due_id)!;
    const newPaid = roundCurrency(st.paid + it.allocated_amount);
    const newStatus =
      newPaid >= st.net - 0.005 ? "paid" : newPaid > 0 ? "partial" : "unpaid";
    return {
      ...it,
      previous_paid: st.paid,
      new_paid: newPaid,
      new_status: newStatus,
    };
  });

  const allocationBreakdown: FeeAllocationBreakdown & {
    client_mutation_id?: string | null;
  } = {
    type: "family_fifo",
    old_arrears_paid: fifo.oldArrearsAllocated,
    current_fee_paid: fifo.currentDuesAllocated,
    late_fee: lateFee,
    gst_amount: gstAmount,
    unallocated_amount: fifo.unallocatedAmount,
    installment_label: installmentLabel,
    items: breakdownItems,
    refunds: [],
    ...(clientMutationId ? { client_mutation_id: clientMutationId } : {}),
  };

  // Insert fee_transactions row first (guarded by idx_fee_tx_unique_slip)
  const { data: insertedTx, error: txErr } = await supabaseAdmin
    .from("fee_transactions")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionId,
      student_id: primaryStudentId,
      family_id: familyId,
      receipt_no: receiptNo,
      payment_date: paymentDate,
      total_amount: totalAmount,
      payment_mode: paymentMode,
      cash_amount: cashAmount,
      online_amount: onlineAmount,
      late_fee: lateFee,
      gst_amount: gstAmount,
      old_arrears_paid: fifo.oldArrearsAllocated,
      current_fee_paid: fifo.currentDuesAllocated,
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
      {
        error: `Failed to record family receipt: ${
          txErr?.message ?? "Unknown error"
        }`,
      },
      { status: 500 }
    );
  }

  // Track rollback mutations in case a downstream write fails
  const appliedDues: { id: string; prevPaid: number; prevStatus: string }[] = [];
  let updatedArrears = false;

  try {
    if (breakdownItems.length > 0) {
      const txItemsPayload = breakdownItems.map((it) => ({
        school_id: schoolId,
        transaction_id: insertedTx.id,
        due_id: it.due_id,
        allocated_amount: it.allocated_amount,
      }));
      const { error: itemsErr } = await supabaseAdmin
        .from("fee_transaction_items")
        .insert(txItemsPayload);
      if (itemsErr) throw new Error(itemsErr.message);

      for (const it of breakdownItems) {
        const { error: dueUpdErr } = await supabaseAdmin
          .from("student_fee_dues")
          .update({
            paid_amount: it.new_paid,
            status: it.new_status,
            updated_at: new Date().toISOString(),
          })
          .eq("id", it.due_id)
          .eq("school_id", schoolId);
        if (dueUpdErr) throw new Error(dueUpdErr.message);
        appliedDues.push({
          id: it.due_id,
          prevPaid: it.previous_paid,
          prevStatus: dueStateMap.get(it.due_id)?.status ?? "unpaid",
        });
      }
    }

    if (fifo.oldArrearsAllocated > 0) {
      const nextOldPaid = roundCurrency(
        oldArrearsPaidBefore + fifo.oldArrearsAllocated
      );
      const { error: famUpdErr } = await supabaseAdmin
        .from("families")
        .update({ old_arrears_paid: nextOldPaid })
        .eq("id", familyId)
        .eq("school_id", schoolId);
      if (famUpdErr) throw new Error(famUpdErr.message);
      updatedArrears = true;
    }
  } catch (err) {
    // Compensating rollback so ledger stays consistent
    if (updatedArrears) {
      await supabaseAdmin
        .from("families")
        .update({ old_arrears_paid: oldArrearsPaidBefore })
        .eq("id", familyId)
        .eq("school_id", schoolId);
    }
    for (const prev of appliedDues) {
      await supabaseAdmin
        .from("student_fee_dues")
        .update({
          paid_amount: prev.prevPaid,
          status: prev.prevStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", prev.id)
        .eq("school_id", schoolId);
    }
    await supabaseAdmin
      .from("fee_transactions")
      .delete()
      .eq("id", insertedTx.id)
      .eq("school_id", schoolId);

    return NextResponse.json(
      {
        error: `Failed while allocating FIFO payment: ${
          err instanceof Error ? err.message : "Unknown error"
        }`,
      },
      { status: 500 }
    );
  }

  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "FAMILY_FEE_COLLECTED",
    entity_type: "fee_transaction",
    details: {
      transaction_id: insertedTx.id,
      receipt_no: insertedTx.receipt_no,
      physical_slip_no: physicalSlipNo,
      family_id: familyId,
      family_code: family.family_code,
      father_name: family.father_name,
      total_amount: totalAmount,
      cash_amount: cashAmount,
      online_amount: onlineAmount,
      late_fee: lateFee,
      gst_amount: gstAmount,
      old_arrears_paid: fifo.oldArrearsAllocated,
      current_fee_paid: fifo.currentDuesAllocated,
      unallocated_amount: fifo.unallocatedAmount,
      payment_mode: paymentMode,
      items_count: breakdownItems.length,
    },
  });

  return NextResponse.json(
    {
      transaction_id: insertedTx.id,
      receipt_no: insertedTx.receipt_no,
      physical_slip_no: physicalSlipNo,
      payment_date: paymentDate,
      payment_mode: paymentMode,
      total_amount: totalAmount,
      cash_amount: cashAmount,
      online_amount: onlineAmount,
      late_fee: lateFee,
      gst_amount: gstAmount,
      old_arrears_paid: fifo.oldArrearsAllocated,
      current_fee_paid: fifo.currentDuesAllocated,
      unallocated_amount: fifo.unallocatedAmount,
      installment_label: installmentLabel,
      family_id: familyId,
      family_code: family.family_code,
      father_name: family.father_name,
      phone: family.whatsapp_number || family.primary_phone,
      allocation_breakdown: allocationBreakdown,
    },
    { status: 201 }
  );
}
