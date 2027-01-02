import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { roundCurrency } from "@/lib/fees/calc";
import { fetchAllPaged } from "@/lib/supabase/pagination";
import {
  computeFamilyFeeStatus,
  isTuitionFeeHead,
  pickThirdChildWaiverTarget,
} from "@/lib/fees/family-policy";
import {
  normalizeFeePolicyConfig,
  type FamilyLedgerItem,
  type FamilyLedgerKpis,
  type FamilyLedgerResponse,
  type FamilySiblingDueDetail,
  type FeePolicyConfig,
} from "@/types/fees";

export interface RawFamilyRow {
  id: string;
  family_code: string;
  father_name: string;
  mother_name: string | null;
  primary_phone: string;
  whatsapp_number: string | null;
  village: string | null;
  address: string | null;
  annual_income: number | null;
  old_fees_arrears: number;
  old_arrears_paid: number;
  concession_amount: number;
  concession_reason: string | null;
  portal_enabled?: boolean | null;
  portal_pin_hash?: string | null;
  portal_last_login?: string | null;
}

export interface RawStudentRow {
  id: string;
  family_id: string | null;
  admission_no: string;
  scholar_no: string | null;
  full_name: string;
  status: string;
}

interface RawDueRow {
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

export interface RawTxRow {
  id: string;
  family_id: string | null;
  student_id: string;
  payment_date: string;
  payment_mode: string;
  total_amount: number;
  cash_amount: number;
  online_amount: number;
  refunded_amount: number;
  status: string;
}

export interface RawRefundRow {
  transaction_id: string;
  refund_amount: number;
  refund_mode: string;
}

export interface FamilyLedgerPrefetchedData {
  classes?: { id: string; name: string; section: string; display_order: number }[];
  families?: RawFamilyRow[];
  students?: RawStudentRow[];
  enrollments?: { student_id: string; class_id: string }[];
  transactions?: RawTxRow[];
  refunds?: RawRefundRow[];
}

export async function loadFamilyLedgerData(params: {
  supabase: SupabaseClient;
  schoolId: string;
  sessionId: string | null;
  sessionName: string | null;
  search?: string;
  classId?: string;
  village?: string;
  siblingsOnly?: boolean;
  status?: string;
  minDue?: number;
  prefetched?: FamilyLedgerPrefetchedData;
}): Promise<FamilyLedgerResponse> {
  const { supabase, schoolId, sessionId, sessionName, prefetched } = params;

  const [
    settingsRes,
    classesRes,
    familiesRes,
    studentsRes,
    headsRes,
    enrollRes,
    duesRes,
    txRes,
    refundsRes,
  ] = await Promise.all([
    supabase
      .from("school_settings")
      .select("fee_config")
      .eq("school_id", schoolId)
      .maybeSingle<{ fee_config: Record<string, unknown> | null }>(),
    prefetched?.classes
      ? Promise.resolve({ data: prefetched.classes, error: null })
      : supabase
          .from("classes")
          .select("id, name, section, display_order")
          .eq("school_id", schoolId)
          .order("display_order", { ascending: true })
          .order("name", { ascending: true })
          .order("section", { ascending: true })
          .returns<{ id: string; name: string; section: string; display_order: number }[]>(),
    prefetched?.families
      ? Promise.resolve({ data: prefetched.families, error: null })
      : fetchAllPaged<RawFamilyRow>((from, to) =>
          supabase
            .from("families")
            .select(
              "id, family_code, father_name, mother_name, primary_phone, whatsapp_number, village, address, annual_income, old_fees_arrears, old_arrears_paid, concession_amount, concession_reason, portal_enabled, portal_pin_hash, portal_last_login"
            )
            .eq("school_id", schoolId)
            .order("father_name", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to)
        ),
    prefetched?.students
      ? Promise.resolve({ data: prefetched.students, error: null })
      : fetchAllPaged<RawStudentRow>((from, to) =>
          supabase
            .from("students")
            .select("id, family_id, admission_no, scholar_no, full_name, status")
            .eq("school_id", schoolId)
            .eq("status", "active")
            .order("id", { ascending: true })
            .range(from, to)
        ),
    supabase
      .from("fee_heads")
      .select("id, name, code")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string; code: string | null }[]>(),
    !sessionId
      ? Promise.resolve({ data: [] as { student_id: string; class_id: string }[], error: null })
      : prefetched?.enrollments
        ? Promise.resolve({ data: prefetched.enrollments, error: null })
        : fetchAllPaged<{ student_id: string; class_id: string }>((from, to) =>
            supabase
              .from("student_enrollments")
              .select("student_id, class_id")
              .eq("school_id", schoolId)
              .eq("academic_session_id", sessionId)
              .order("id", { ascending: true })
              .range(from, to)
          ),
    sessionId
      ? fetchAllPaged<RawDueRow>((from, to) =>
          supabase
            .from("student_fee_dues")
            .select(
              "id, student_id, fee_head_id, billing_period, due_date, base_amount, concession_amount, net_amount, paid_amount, status"
            )
            .eq("school_id", schoolId)
            .eq("academic_session_id", sessionId)
            .neq("status", "waived")
            .order("due_date", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to)
        )
      : Promise.resolve({ data: [] as RawDueRow[], error: null }),
    !sessionId
      ? Promise.resolve({ data: [] as RawTxRow[], error: null })
      : prefetched?.transactions
        ? Promise.resolve({ data: prefetched.transactions, error: null })
        : fetchAllPaged<RawTxRow>((from, to) =>
            supabase
              .from("fee_transactions")
              .select(
                "id, family_id, student_id, payment_date, payment_mode, total_amount, cash_amount, online_amount, refunded_amount, status"
              )
              .eq("school_id", schoolId)
              .eq("academic_session_id", sessionId)
              .neq("status", "cancelled")
              .order("id", { ascending: true })
              .range(from, to)
          ),
    prefetched?.refunds
      ? Promise.resolve({ data: prefetched.refunds, error: null })
      : fetchAllPaged<RawRefundRow>((from, to) =>
          supabase
            .from("fee_refunds")
            .select("transaction_id, refund_amount, refund_mode")
            .eq("school_id", schoolId)
            .order("id", { ascending: true })
            .range(from, to)
        ),
  ]);

  const firstErr =
    settingsRes.error ||
    classesRes.error ||
    familiesRes.error ||
    studentsRes.error ||
    headsRes.error ||
    enrollRes.error ||
    duesRes.error ||
    txRes.error ||
    refundsRes.error;
  if (firstErr) {
    throw new Error(`Failed to load family fee ledger: ${firstErr.message}`);
  }

  const feeConfig: FeePolicyConfig = normalizeFeePolicyConfig(
    settingsRes.data?.fee_config
  );
  const classes = classesRes.data ?? [];
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const headMap = new Map((headsRes.data ?? []).map((h) => [h.id, h]));

  const enrollClassByStudent = new Map<string, string>();
  for (const e of enrollRes.data ?? []) {
    enrollClassByStudent.set(e.student_id, e.class_id);
  }

  const studentsByFamily = new Map<string, RawStudentRow[]>();
  const studentFamilyMap = new Map<string, string>();
  for (const st of studentsRes.data ?? []) {
    if (!st.family_id) continue;
    studentFamilyMap.set(st.id, st.family_id);
    const list = studentsByFamily.get(st.family_id) ?? [];
    list.push(st);
    studentsByFamily.set(st.family_id, list);
  }

  const duesByStudent = new Map<string, RawDueRow[]>();
  for (const d of duesRes.data ?? []) {
    const list = duesByStudent.get(d.student_id) ?? [];
    list.push(d);
    duesByStudent.set(d.student_id, list);
  }

  // Group cash/online refund deductions by transaction
  const cashRefundByTx = new Map<string, number>();
  const onlineRefundByTx = new Map<string, number>();
  for (const r of refundsRes.data ?? []) {
    const amt = Number(r.refund_amount) || 0;
    if (r.refund_mode === "cash") {
      cashRefundByTx.set(
        r.transaction_id,
        roundCurrency((cashRefundByTx.get(r.transaction_id) ?? 0) + amt)
      );
    } else {
      onlineRefundByTx.set(
        r.transaction_id,
        roundCurrency((onlineRefundByTx.get(r.transaction_id) ?? 0) + amt)
      );
    }
  }

  const txAggByFamily = new Map<
    string,
    { cashPaid: number; onlinePaid: number; receiptCount: number; lastDate: string | null }
  >();
  for (const tx of txRes.data ?? []) {
    const famId = tx.family_id ?? studentFamilyMap.get(tx.student_id);
    if (!famId) continue;

    const totalAmt = Number(tx.total_amount) || 0;
    let cashAmt = Number(tx.cash_amount) || 0;
    let onlineAmt = Number(tx.online_amount) || 0;
    // Fallback for pre-Sprint-6B receipts where cash_amount/online_amount are both 0
    if (cashAmt === 0 && onlineAmt === 0 && totalAmt > 0) {
      if (tx.payment_mode === "cash") cashAmt = totalAmt;
      else onlineAmt = totalAmt;
    }

    const netCash = Math.max(
      0,
      roundCurrency(cashAmt - (cashRefundByTx.get(tx.id) ?? 0))
    );
    const netOnline = Math.max(
      0,
      roundCurrency(onlineAmt - (onlineRefundByTx.get(tx.id) ?? 0))
    );

    const prev = txAggByFamily.get(famId) ?? {
      cashPaid: 0,
      onlinePaid: 0,
      receiptCount: 0,
      lastDate: null,
    };
    prev.cashPaid = roundCurrency(prev.cashPaid + netCash);
    prev.onlinePaid = roundCurrency(prev.onlinePaid + netOnline);
    prev.receiptCount += 1;
    if (!prev.lastDate || tx.payment_date > prev.lastDate) {
      prev.lastDate = tx.payment_date;
    }
    txAggByFamily.set(famId, prev);
  }

  const villageSet = new Set<string>();
  const allItems: FamilyLedgerItem[] = [];

  for (const fam of familiesRes.data ?? []) {
    const village = fam.village?.trim() || null;
    if (village) villageSet.add(village);

    const kids = studentsByFamily.get(fam.id) ?? [];
    const oldArrears = Math.max(0, roundCurrency(Number(fam.old_fees_arrears) || 0));
    const oldPaid = Math.max(0, roundCurrency(Number(fam.old_arrears_paid) || 0));
    const oldPending = Math.max(0, roundCurrency(oldArrears - oldPaid));
    const famConcession = Math.max(
      0,
      roundCurrency(Number(fam.concession_amount) || 0)
    );

    const rawKidsForPolicy = kids.map((st) => {
      const classId = enrollClassByStudent.get(st.id) ?? null;
      const cls = classId ? classMap.get(classId) : undefined;
      const sDues = duesByStudent.get(st.id) ?? [];
      let tuitionTotal = 0;
      let duesTotal = 0;
      for (const d of sDues) {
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
        full_name: st.full_name,
        admission_no: st.admission_no,
        scholar_no: st.scholar_no,
        class_id: classId,
        class_name: cls?.name ?? "Unassigned",
        class_section: cls?.section ?? "",
        class_label: cls ? `${cls.name} - ${cls.section}` : "Unassigned",
        display_order: cls?.display_order ?? 999,
        dues_total: duesTotal,
        tuition_total: tuitionTotal,
        rawDues: sDues,
      };
    });

    const waivedTarget = pickThirdChildWaiverTarget(rawKidsForPolicy, feeConfig);
    const waivedStudentId = waivedTarget?.student_id ?? null;

    let currentDuesTotal = 0;
    let currentPaidTotal = 0;
    let autoWaiverAmount = 0;

    const siblings: FamilySiblingDueDetail[] = rawKidsForPolicy.map((k) => {
      const isWaivedKid = waivedStudentId === k.student_id;
      let kidPaid = 0;
      let kidWaived = 0;
      let kidPending = 0;
      const pendingItems: FamilySiblingDueDetail["pending_items"] = [];

      for (const d of k.rawDues) {
        const net =
          d.net_amount !== null && d.net_amount !== undefined
            ? Number(d.net_amount)
            : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
        const paid = Number(d.paid_amount) || 0;
        const rawBal = Math.max(0, roundCurrency(net - paid));
        const head = headMap.get(d.fee_head_id);
        const isTuition = isTuitionFeeHead(head?.name, head?.code);
        const isWaivedByPolicy = isWaivedKid && isTuition;

        kidPaid = roundCurrency(kidPaid + paid);
        if (isWaivedByPolicy && rawBal > 0) {
          kidWaived = roundCurrency(kidWaived + rawBal);
        } else if (rawBal > 0) {
          kidPending = roundCurrency(kidPending + rawBal);
        }

        if (rawBal > 0) {
          pendingItems.push({
            due_id: d.id,
            fee_head_id: d.fee_head_id,
            fee_head_name: head?.name ?? "Fee",
            fee_head_code: head?.code ?? null,
            billing_period: d.billing_period,
            due_date: d.due_date,
            net_amount: net,
            paid_amount: paid,
            balance_amount: rawBal,
            is_waived_by_policy: isWaivedByPolicy,
          });
        }
      }

      currentDuesTotal = roundCurrency(currentDuesTotal + k.dues_total);
      currentPaidTotal = roundCurrency(currentPaidTotal + kidPaid);
      autoWaiverAmount = roundCurrency(autoWaiverAmount + kidWaived);

      return {
        student_id: k.student_id,
        full_name: k.full_name,
        admission_no: k.admission_no,
        scholar_no: k.scholar_no,
        class_id: k.class_id,
        class_name: k.class_name,
        class_section: k.class_section,
        class_label: k.class_label,
        display_order: k.display_order,
        dues_total: k.dues_total,
        paid_total: kidPaid,
        waived_amount: kidWaived,
        pending_due: kidPending,
        is_third_child_waived: isWaivedKid,
        pending_items: pendingItems,
      };
    });

    const netPayable = Math.max(
      0,
      roundCurrency(
        oldArrears + currentDuesTotal - famConcession - autoWaiverAmount
      )
    );
    const totalPaid = roundCurrency(oldPaid + currentPaidTotal);
    const totalPending = Math.max(0, roundCurrency(netPayable - totalPaid));
    const currentPendingTotal = Math.max(
      0,
      roundCurrency(totalPending - oldPending)
    );
    const paidPct =
      netPayable > 0
        ? Math.min(100, Math.round((totalPaid / netPayable) * 100))
        : 100;
    const status = computeFamilyFeeStatus(
      netPayable,
      totalPaid,
      totalPending,
      feeConfig.roundingTolerance
    );
    const txAgg = txAggByFamily.get(fam.id);

    allItems.push({
      family_id: fam.id,
      family_code: fam.family_code,
      father_name: fam.father_name,
      mother_name: fam.mother_name,
      primary_phone: fam.primary_phone,
      whatsapp_number: fam.whatsapp_number,
      village,
      address: fam.address,
      annual_income:
        fam.annual_income !== null && fam.annual_income !== undefined
          ? Number(fam.annual_income)
          : null,
      old_fees_arrears: oldArrears,
      old_arrears_paid: oldPaid,
      old_arrears_pending: oldPending,
      concession_amount: famConcession,
      concession_reason: fam.concession_reason,
      auto_waiver_amount: autoWaiverAmount,
      waived_student_id: waivedStudentId,
      siblings,
      siblings_count: siblings.length,
      current_dues_total: currentDuesTotal,
      current_paid_total: currentPaidTotal,
      current_pending_total: currentPendingTotal,
      net_payable: netPayable,
      total_paid: totalPaid,
      cash_paid: txAgg?.cashPaid ?? 0,
      online_paid: txAgg?.onlinePaid ?? 0,
      total_pending: totalPending,
      paid_pct: paidPct,
      receipt_count: txAgg?.receiptCount ?? 0,
      last_payment_date: txAgg?.lastDate ?? null,
      status,
      portal_enabled: fam.portal_enabled !== false,
      portal_has_pin: Boolean(fam.portal_pin_hash),
      portal_last_login: fam.portal_last_login ?? null,
    });
  }

  const searchQ = (params.search ?? "").trim().toLowerCase();
  const classFilter = (params.classId ?? "").trim();
  const villageFilter = (params.village ?? "").trim().toLowerCase();
  const statusFilter = (params.status ?? "").trim().toLowerCase();
  const minDue = Number(params.minDue ?? 0);

  const filtered = allItems.filter((item) => {
    if (params.siblingsOnly && item.siblings_count < 2) return false;
    if (classFilter && classFilter !== "all") {
      if (!item.siblings.some((s) => s.class_id === classFilter)) return false;
    }
    if (villageFilter && villageFilter !== "all") {
      if ((item.village ?? "").toLowerCase() !== villageFilter) return false;
    }
    if (statusFilter && statusFilter !== "all") {
      if (item.status.toLowerCase() !== statusFilter) return false;
    }
    if (Number.isFinite(minDue) && minDue > 0) {
      if (item.total_pending < minDue) return false;
    }
    if (searchQ) {
      const sibText = item.siblings
        .map((s) => `${s.full_name} ${s.admission_no} ${s.scholar_no ?? ""} ${s.class_label}`)
        .join(" ");
      const hay = `${item.family_code} ${item.father_name} ${item.mother_name ?? ""} ${
        item.primary_phone
      } ${item.whatsapp_number ?? ""} ${item.village ?? ""} ${sibText}`.toLowerCase();
      if (!hay.includes(searchQ)) return false;
    }
    return true;
  });

  // Sort pending families first by highest pending, then alphabetically
  filtered.sort((a, b) => {
    if (b.total_pending !== a.total_pending) {
      return b.total_pending - a.total_pending;
    }
    return a.father_name.localeCompare(b.father_name);
  });

  const kpis: FamilyLedgerKpis = {
    totalFamilies: filtered.length,
    totalExpected: 0,
    oldArrearsPending: 0,
    oldArrearsTotal: 0,
    oldArrearsPaidTotal: 0,
    currentDuesTotal: 0,
    currentCollected: 0,
    totalCollected: 0,
    totalConcessions: 0,
    totalAutoWaivers: 0,
    netPending: 0,
    clearedCount: 0,
    partialCount: 0,
    pendingCount: 0,
  };

  for (const f of filtered) {
    kpis.totalExpected = roundCurrency(kpis.totalExpected + f.net_payable);
    kpis.oldArrearsTotal = roundCurrency(kpis.oldArrearsTotal + f.old_fees_arrears);
    kpis.oldArrearsPaidTotal = roundCurrency(
      kpis.oldArrearsPaidTotal + f.old_arrears_paid
    );
    kpis.oldArrearsPending = roundCurrency(
      kpis.oldArrearsPending + f.old_arrears_pending
    );
    kpis.currentDuesTotal = roundCurrency(
      kpis.currentDuesTotal + f.current_dues_total
    );
    kpis.currentCollected = roundCurrency(
      kpis.currentCollected + f.current_paid_total
    );
    kpis.totalCollected = roundCurrency(kpis.totalCollected + f.total_paid);
    kpis.totalConcessions = roundCurrency(
      kpis.totalConcessions + f.concession_amount
    );
    kpis.totalAutoWaivers = roundCurrency(
      kpis.totalAutoWaivers + f.auto_waiver_amount
    );
    kpis.netPending = roundCurrency(kpis.netPending + f.total_pending);

    if (f.status === "Cleared") kpis.clearedCount += 1;
    else if (f.status === "Partial") kpis.partialCount += 1;
    else kpis.pendingCount += 1;
  }

  return {
    families: filtered,
    kpis,
    feeConfig,
    classes,
    villages: Array.from(villageSet).sort((a, b) => a.localeCompare(b)),
    activeSessionId: sessionId,
    activeSessionName: sessionName,
  };
}
