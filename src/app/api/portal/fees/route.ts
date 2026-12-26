import { NextResponse } from "next/server";
import { requirePortalSession } from "@/lib/auth/portal-session";
import { roundCurrency } from "@/lib/fees/calc";
import {
  computeFamilyFeeStatus,
  isTuitionFeeHead,
  pickThirdChildWaiverTarget,
} from "@/lib/fees/family-policy";
import {
  normalizeFeePolicyConfig,
  type FeeAllocationBreakdown,
} from "@/types/fees";
import type {
  PortalFeeReceipt,
  PortalFeesResponse,
  PortalSiblingFeeSummary,
} from "@/types/portal";

const NO_CACHE = { "Cache-Control": "private, no-store" };

interface RawDue {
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
}

interface RawTx {
  id: string;
  student_id: string;
  family_id: string | null;
  receipt_no: string;
  payment_date: string;
  total_amount: number;
  payment_mode: string;
  cash_amount: number;
  online_amount: number;
  late_fee: number;
  gst_amount: number;
  old_arrears_paid: number;
  current_fee_paid: number;
  physical_slip_no: string | null;
  installment_label: string | null;
  refunded_amount: number;
  allocation_breakdown: FeeAllocationBreakdown | null;
  reference_no: string | null;
  remarks: string | null;
  collected_by: string | null;
  status: string;
}

export async function GET() {
  // Strictly Parent Mode only — students cannot access family fee ledger.
  const auth = await requirePortalSession({ parentOnly: true });
  if (!auth.authorized) return auth.response;

  const { supabaseAdmin, school, family, activeSession, children } = auth.ctx;
  const studentIds = children.map((c) => c.id);

  // Build strict OR filter scoped ONLY to this family or its active children
  const txFilter =
    studentIds.length > 0
      ? `family_id.eq.${family.id},student_id.in.(${studentIds.join(",")})`
      : `family_id.eq.${family.id}`;

  const [settingsRes, famRowRes, headsRes, classesRes, duesRes, txRes, profilesRes] =
    await Promise.all([
      supabaseAdmin
        .from("school_settings")
        .select("fee_config, principal_signature_url, school_stamp_url")
        .eq("school_id", school.id)
        .maybeSingle<{
          fee_config: Record<string, unknown> | null;
          principal_signature_url: string | null;
          school_stamp_url: string | null;
        }>(),
      supabaseAdmin
        .from("families")
        .select(
          "family_code, father_name, mother_name, primary_phone, village, address, old_fees_arrears, old_arrears_paid, concession_amount, concession_reason"
        )
        .eq("id", family.id)
        .eq("school_id", school.id)
        .single<{
          family_code: string;
          father_name: string;
          mother_name: string | null;
          primary_phone: string;
          village: string | null;
          address: string | null;
          old_fees_arrears: number;
          old_arrears_paid: number;
          concession_amount: number;
          concession_reason: string | null;
        }>(),
      supabaseAdmin
        .from("fee_heads")
        .select("id, name, code")
        .eq("school_id", school.id)
        .returns<{ id: string; name: string; code: string | null }[]>(),
      supabaseAdmin
        .from("classes")
        .select("id, display_order")
        .eq("school_id", school.id)
        .returns<{ id: string; display_order: number }[]>(),
      activeSession && studentIds.length > 0
        ? supabaseAdmin
            .from("student_fee_dues")
            .select(
              "id, student_id, fee_head_id, billing_period, due_date, base_amount, concession_amount, net_amount, paid_amount, status"
            )
            .eq("school_id", school.id)
            .eq("academic_session_id", activeSession.id)
            .neq("status", "waived")
            .in("student_id", studentIds)
            .order("due_date", { ascending: true })
            .returns<RawDue[]>()
        : Promise.resolve({ data: [] as RawDue[] }),
      supabaseAdmin
        .from("fee_transactions")
        .select(
          "id, student_id, family_id, receipt_no, payment_date, total_amount, payment_mode, cash_amount, online_amount, late_fee, gst_amount, old_arrears_paid, current_fee_paid, physical_slip_no, installment_label, refunded_amount, allocation_breakdown, reference_no, remarks, collected_by, status"
        )
        .eq("school_id", school.id)
        .neq("status", "cancelled")
        .or(txFilter)
        .order("payment_date", { ascending: false })
        .order("created_at", { ascending: false })
        .returns<RawTx[]>(),
      supabaseAdmin
        .from("user_profiles")
        .select("id, full_name")
        .eq("school_id", school.id)
        .returns<{ id: string; full_name: string }[]>(),
    ]);

  if (famRowRes.error || !famRowRes.data) {
    return NextResponse.json(
      { error: "Unable to load family fee summary." },
      { status: 500 }
    );
  }

  const feeConfig = normalizeFeePolicyConfig(settingsRes.data?.fee_config);
  const headMap = new Map((headsRes.data ?? []).map((h) => [h.id, h]));
  const orderMap = new Map((classesRes.data ?? []).map((c) => [c.id, c.display_order]));
  const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p.full_name]));
  const childMap = new Map(children.map((c) => [c.id, c]));
  const dues = duesRes.data ?? [];
  const txs = txRes.data ?? [];

  // Load fee_transaction_items for receipts lacking allocation_breakdown.items
  const txIdsNeedingItems = txs
    .filter(
      (t) =>
        !Array.isArray(t.allocation_breakdown?.items) ||
        t.allocation_breakdown!.items!.length === 0
    )
    .map((t) => t.id);

  const txItemsRes =
    txIdsNeedingItems.length > 0
      ? await supabaseAdmin
          .from("fee_transaction_items")
          .select("id, transaction_id, due_id, allocated_amount")
          .eq("school_id", school.id)
          .in("transaction_id", txIdsNeedingItems)
          .returns<
            {
              id: string;
              transaction_id: string;
              due_id: string;
              allocated_amount: number;
            }[]
          >()
      : { data: [] as { id: string; transaction_id: string; due_id: string; allocated_amount: number }[] };

  const duesById = new Map(dues.map((d) => [d.id, d]));
  const itemsByTx = new Map<
    string,
    { id: string; due_id: string; allocated_amount: number }[]
  >();
  for (const it of txItemsRes.data ?? []) {
    const arr = itemsByTx.get(it.transaction_id) ?? [];
    arr.push(it);
    itemsByTx.set(it.transaction_id, arr);
  }

  // Group dues per child & apply 3rd-child waiver policy consistently
  const kidsForPolicy = children.map((c) => {
    const cDues = dues.filter((d) => d.student_id === c.id);
    let duesTotal = 0;
    let tuitionTotal = 0;
    for (const d of cDues) {
      const net =
        d.net_amount !== null && d.net_amount !== undefined
          ? Number(d.net_amount)
          : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
      duesTotal = roundCurrency(duesTotal + net);
      const h = headMap.get(d.fee_head_id);
      if (isTuitionFeeHead(h?.name, h?.code)) {
        tuitionTotal = roundCurrency(tuitionTotal + net);
      }
    }
    return {
      student_id: c.id,
      class_name: c.class_name ?? "",
      display_order: c.class_id ? orderMap.get(c.class_id) ?? 999 : 999,
      dues_total: duesTotal,
      tuition_total: tuitionTotal,
      child: c,
      rawDues: cDues,
    };
  });

  const waivedTarget = pickThirdChildWaiverTarget(kidsForPolicy, feeConfig);
  const waivedStudentId = waivedTarget?.student_id ?? null;

  let currentDuesTotal = 0;
  let currentPaidTotal = 0;
  let autoWaiverAmount = 0;

  const siblings: PortalSiblingFeeSummary[] = kidsForPolicy.map((k) => {
    const isWaivedKid = waivedStudentId === k.student_id;
    let paidTotal = 0;
    let waivedAmount = 0;
    let pendingDue = 0;
    const pendingItems: PortalSiblingFeeSummary["pending_items"] = [];

    for (const d of k.rawDues) {
      const net =
        d.net_amount !== null && d.net_amount !== undefined
          ? Number(d.net_amount)
          : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
      const paid = Number(d.paid_amount) || 0;
      const bal = Math.max(0, roundCurrency(net - paid));
      const head = headMap.get(d.fee_head_id);
      const isWaivedByPolicy = isWaivedKid && isTuitionFeeHead(head?.name, head?.code);

      paidTotal = roundCurrency(paidTotal + paid);
      if (isWaivedByPolicy && bal > 0) {
        waivedAmount = roundCurrency(waivedAmount + bal);
      } else if (bal > 0) {
        pendingDue = roundCurrency(pendingDue + bal);
      }

      if (bal > 0) {
        pendingItems.push({
          due_id: d.id,
          fee_head_name: head?.name ?? "Fee",
          billing_period: d.billing_period,
          due_date: d.due_date,
          net_amount: net,
          paid_amount: paid,
          balance_amount: bal,
          is_waived_by_policy: isWaivedByPolicy,
        });
      }
    }

    currentDuesTotal = roundCurrency(currentDuesTotal + k.dues_total);
    currentPaidTotal = roundCurrency(currentPaidTotal + paidTotal);
    autoWaiverAmount = roundCurrency(autoWaiverAmount + waivedAmount);

    return {
      student_id: k.student_id,
      full_name: k.child.full_name,
      admission_no: k.child.admission_no,
      scholar_no: k.child.scholar_no,
      class_label: k.child.class_label,
      dues_total: k.dues_total,
      paid_total: paidTotal,
      waived_amount: waivedAmount,
      pending_due: pendingDue,
      is_third_child_waived: isWaivedKid,
      pending_items: pendingItems,
    };
  });

  const f = famRowRes.data;
  const oldArrears = Math.max(0, roundCurrency(Number(f.old_fees_arrears) || 0));
  const oldPaid = Math.max(0, roundCurrency(Number(f.old_arrears_paid) || 0));
  const oldPending = Math.max(0, roundCurrency(oldArrears - oldPaid));
  const famConcession = Math.max(0, roundCurrency(Number(f.concession_amount) || 0));
  const netPayable = Math.max(
    0,
    roundCurrency(oldArrears + currentDuesTotal - famConcession - autoWaiverAmount)
  );
  const totalPaid = roundCurrency(oldPaid + currentPaidTotal);
  const totalPending = Math.max(0, roundCurrency(netPayable - totalPaid));
  const currentPendingTotal = Math.max(0, roundCurrency(totalPending - oldPending));
  const paidPct =
    netPayable > 0 ? Math.min(100, Math.round((totalPaid / netPayable) * 100)) : 100;
  const status = computeFamilyFeeStatus(
    netPayable,
    totalPaid,
    totalPending,
    feeConfig.roundingTolerance
  );

  const receipts: PortalFeeReceipt[] = txs.map((tx) => {
    const primaryChild = childMap.get(tx.student_id);
    const totalAmt = Number(tx.total_amount) || 0;
    let cashAmt = Number(tx.cash_amount) || 0;
    let onlineAmt = Number(tx.online_amount) || 0;
    if (cashAmt === 0 && onlineAmt === 0 && totalAmt > 0) {
      if (tx.payment_mode === "cash") cashAmt = totalAmt;
      else onlineAmt = totalAmt;
    }

    const breakdownItems = Array.isArray(tx.allocation_breakdown?.items)
      ? tx.allocation_breakdown!.items!
      : null;

    const items: PortalFeeReceipt["items"] =
      breakdownItems && breakdownItems.length > 0
        ? breakdownItems.map((b, idx) => ({
            id: b.due_id || String(idx),
            due_id: b.due_id,
            student_name: b.student_name,
            admission_no: b.admission_no,
            class_label: b.class_label,
            fee_head_name: b.fee_head_name,
            billing_period: b.billing_period,
            allocated_amount: Number(b.allocated_amount) || 0,
          }))
        : (itemsByTx.get(tx.id) ?? []).map((it) => {
            const due = duesById.get(it.due_id);
            const st = due ? childMap.get(due.student_id) : undefined;
            const head = due ? headMap.get(due.fee_head_id) : undefined;
            return {
              id: it.id,
              due_id: it.due_id,
              student_name: st?.full_name ?? primaryChild?.full_name,
              admission_no: st?.admission_no ?? primaryChild?.admission_no,
              class_label: st?.class_label ?? primaryChild?.class_label,
              fee_head_name: head?.name ?? "Fee",
              billing_period: due?.billing_period ?? "—",
              allocated_amount: Number(it.allocated_amount) || 0,
            };
          });

    return {
      id: tx.id,
      receipt_no: tx.receipt_no,
      physical_slip_no: tx.physical_slip_no,
      payment_date: tx.payment_date,
      payment_mode: tx.payment_mode,
      total_amount: totalAmt,
      cash_amount: cashAmt,
      online_amount: onlineAmt,
      late_fee: Number(tx.late_fee) || 0,
      gst_amount: Number(tx.gst_amount) || 0,
      old_arrears_paid: Number(tx.old_arrears_paid) || 0,
      current_fee_paid: Number(tx.current_fee_paid) || 0,
      refunded_amount: Number(tx.refunded_amount) || 0,
      installment_label: tx.installment_label,
      reference_no: tx.reference_no,
      remarks: tx.remarks,
      status: tx.status,
      collector_name: tx.collected_by
        ? profileMap.get(tx.collected_by) ?? "School Office"
        : "School Office",
      student_name: primaryChild?.full_name ?? f.father_name,
      admission_no: primaryChild?.admission_no ?? f.family_code,
      class_label: primaryChild?.class_label ?? "Family",
      items,
    };
  });

  const payload: PortalFeesResponse = {
    school: {
      ...school,
      principal_signature_url: settingsRes.data?.principal_signature_url ?? null,
      school_stamp_url: settingsRes.data?.school_stamp_url ?? null,
    },
    session: activeSession
      ? { id: activeSession.id, name: activeSession.name }
      : null,
    family: {
      family_code: f.family_code,
      father_name: f.father_name,
      mother_name: f.mother_name,
      primary_phone: f.primary_phone,
      village: f.village,
      address: f.address,
      old_fees_arrears: oldArrears,
      old_arrears_paid: oldPaid,
      old_arrears_pending: oldPending,
      concession_amount: famConcession,
      concession_reason: f.concession_reason,
      auto_waiver_amount: autoWaiverAmount,
      current_dues_total: currentDuesTotal,
      current_paid_total: currentPaidTotal,
      current_pending_total: currentPendingTotal,
      net_payable: netPayable,
      total_paid: totalPaid,
      total_pending: totalPending,
      paid_pct: paidPct,
      status,
    },
    siblings,
    receipts,
  };

  return NextResponse.json(payload, { status: 200, headers: NO_CACHE });
}
