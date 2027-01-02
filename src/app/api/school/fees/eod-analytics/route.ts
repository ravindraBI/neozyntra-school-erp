import { NextResponse } from "next/server";
import {
  requireSchoolUser,
  resolvePrefetchedSession,
} from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { roundCurrency } from "@/lib/fees/calc";
import {
  loadFamilyLedgerData,
  type RawFamilyRow,
  type RawStudentRow,
} from "@/lib/fees/family-ledger-server";
import { parsePhysicalSlipSequence } from "@/lib/fees/family-policy";
import { runPhysicalSlipAudit } from "@/lib/fees/slip-audit";
import { fetchAllPaged } from "@/lib/supabase/pagination";
import { isValidIsoDate } from "@/lib/super-admin/validation";
import type {
  EodAnalyticsResponse,
  EodReceiptRow,
  EodRefundRow,
} from "@/types/fees";

const FEE_ROLES = ["school_admin", "accountant"] as const;
const PRIVATE_CACHE_HEADERS = {
  "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
};

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function formatMonthLabel(ym: string): string {
  const match = ym.match(/^(\d{4})-(\d{2})$/);
  if (!match) return ym;
  const idx = Number.parseInt(match[2], 10) - 1;
  return `${MONTH_SHORT[idx] ?? match[2]} ${match[1]}`;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const todayIst = getTodayDateString();
  const dateFromParam = (searchParams.get("dateFrom") ?? "").trim();
  const dateToParam = (searchParams.get("dateTo") ?? "").trim();
  const dateFrom = isValidIsoDate(dateFromParam) ? dateFromParam : todayIst;
  const dateTo = isValidIsoDate(dateToParam) ? dateToParam : dateFrom;

  const slipPrefixParam = searchParams.get("slipPrefix");
  const slipStartRaw = searchParams.get("slipStart");
  const slipEndRaw = searchParams.get("slipEnd");
  const slipStart =
    slipStartRaw !== null && slipStartRaw.trim() !== ""
      ? Number.parseInt(slipStartRaw, 10)
      : null;
  const slipEnd =
    slipEndRaw !== null && slipEndRaw.trim() !== ""
      ? Number.parseInt(slipEndRaw, 10)
      : null;

  const schoolId = auth.school.id;

  const sessionRes = resolvePrefetchedSession(
    auth.sessions,
    auth.activeSession,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  const sessionId = sessionRes.session?.id ?? null;
  const sessionName = sessionRes.session?.name ?? null;

  // Fetch each shared table EXACTLY ONCE in a single parallel wave, then pass
  // prefetched rows into loadFamilyLedgerData (eliminates 6 duplicate queries).
  const [
    allSchoolTxRes,
    refundsRes,
    studentsRes,
    familiesRes,
    classesRes,
    enrollRes,
    profilesRes,
  ] = await Promise.all([
    fetchAllPaged<{
      id: string;
      academic_session_id: string;
      receipt_no: string;
      physical_slip_no: string | null;
      payment_date: string;
      family_id: string | null;
      student_id: string;
      payment_mode: string;
      total_amount: number;
      cash_amount: number;
      online_amount: number;
      late_fee: number;
      gst_amount: number;
      old_arrears_paid: number;
      current_fee_paid: number;
      refunded_amount: number;
      reference_no: string | null;
      status: string;
      cancelled_reason: string | null;
      collected_by: string | null;
      created_at: string;
    }>((from, to) =>
      auth.supabase
        .from("fee_transactions")
        .select(
          "id, academic_session_id, receipt_no, physical_slip_no, payment_date, family_id, student_id, payment_mode, total_amount, cash_amount, online_amount, late_fee, gst_amount, old_arrears_paid, current_fee_paid, refunded_amount, reference_no, status, cancelled_reason, collected_by, created_at"
        )
        .eq("school_id", schoolId)
        .order("payment_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllPaged<{
      id: string;
      transaction_id: string;
      family_id: string | null;
      student_id: string | null;
      refund_amount: number;
      refund_mode: string;
      reference_no: string | null;
      reason: string;
      refunded_by: string | null;
      created_at: string;
    }>((from, to) =>
      auth.supabase
        .from("fee_refunds")
        .select(
          "id, transaction_id, family_id, student_id, refund_amount, refund_mode, reference_no, reason, refunded_by, created_at"
        )
        .eq("school_id", schoolId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllPaged<RawStudentRow>((from, to) =>
      auth.supabase
        .from("students")
        .select("id, family_id, admission_no, scholar_no, full_name, status")
        .eq("school_id", schoolId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllPaged<RawFamilyRow>((from, to) =>
      auth.supabase
        .from("families")
        .select(
          "id, family_code, father_name, mother_name, primary_phone, whatsapp_number, village, address, annual_income, old_fees_arrears, old_arrears_paid, concession_amount, concession_reason"
        )
        .eq("school_id", schoolId)
        .order("father_name", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    ),
    auth.supabase
      .from("classes")
      .select("id, name, section, display_order")
      .eq("school_id", schoolId)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<
        { id: string; name: string; section: string; display_order: number }[]
      >(),
    sessionId
      ? fetchAllPaged<{ student_id: string; class_id: string }>((from, to) =>
          auth.supabase
            .from("student_enrollments")
            .select("student_id, class_id")
            .eq("school_id", schoolId)
            .eq("academic_session_id", sessionId)
            .order("id", { ascending: true })
            .range(from, to)
        )
      : Promise.resolve({
          data: [] as { student_id: string; class_id: string }[],
          error: null,
        }),
    auth.supabase
      .from("user_profiles")
      .select("id, full_name")
      .eq("school_id", schoolId)
      .returns<{ id: string; full_name: string }[]>(),
  ]);

  const firstErr =
    allSchoolTxRes.error ||
    refundsRes.error ||
    studentsRes.error ||
    familiesRes.error ||
    classesRes.error ||
    enrollRes.error ||
    profilesRes.error;
  if (firstErr) {
    return NextResponse.json(
      { error: `Failed to compute EOD analytics: ${firstErr.message}` },
      { status: 500 }
    );
  }

  const allTx = allSchoolTxRes.data ?? [];
  const allRefunds = refundsRes.data ?? [];
  const ledgerData = await loadFamilyLedgerData({
    supabase: auth.supabase,
    schoolId,
    sessionId,
    sessionName,
    prefetched: {
      classes: classesRes.data ?? [],
      families: familiesRes.data ?? [],
      students: (studentsRes.data ?? []).filter((s) => s.status === "active"),
      enrollments: enrollRes.data ?? [],
      transactions: sessionId
        ? allTx.filter(
            (t) =>
              t.academic_session_id === sessionId && t.status !== "cancelled"
          )
        : [],
      refunds: allRefunds,
    },
  });
  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
  const familyMap = new Map((familiesRes.data ?? []).map((f) => [f.id, f]));
  const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
  const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p.full_name]));
  const txById = new Map(allTx.map((t) => [t.id, t]));
  const classLabelByStudent = new Map<string, string>();
  for (const e of enrollRes.data ?? []) {
    const cls = classMap.get(e.class_id);
    if (cls) classLabelByStudent.set(e.student_id, `${cls.name} - ${cls.section}`);
  }

  // Helper to resolve cash/online split reliably
  const getSplit = (tx: (typeof allTx)[number]) => {
    const total = Number(tx.total_amount) || 0;
    let cash = Number(tx.cash_amount) || 0;
    let online = Number(tx.online_amount) || 0;
    if (cash === 0 && online === 0 && total > 0) {
      if (tx.payment_mode === "cash") cash = total;
      else online = total;
    }
    return { total, cash, online };
  };

  // 1. EOD Closing Register for [dateFrom, dateTo]
  const rangeTx = allTx.filter(
    (t) => t.payment_date >= dateFrom && t.payment_date <= dateTo
  );
  const rangeRefunds = allRefunds.filter((r) => {
    const d = r.created_at.slice(0, 10);
    return d >= dateFrom && d <= dateTo;
  });

  let cashCollected = 0;
  let onlineCollected = 0;
  let grossCollected = 0;
  let lateFeeTotal = 0;
  let gstTotal = 0;
  let oldArrearsCleared = 0;
  let currentFeeCleared = 0;
  let splitCount = 0;
  let cancelledCount = 0;
  let validReceiptCount = 0;

  const slipsInRange: string[] = [];
  const eodReceipts: EodReceiptRow[] = rangeTx.map((tx) => {
    const { total, cash, online } = getSplit(tx);
    const fam = tx.family_id ? familyMap.get(tx.family_id) : undefined;
    const st = studentMap.get(tx.student_id);

    if (tx.status === "cancelled") {
      cancelledCount += 1;
    } else {
      validReceiptCount += 1;
      cashCollected = roundCurrency(cashCollected + cash);
      onlineCollected = roundCurrency(onlineCollected + online);
      grossCollected = roundCurrency(grossCollected + total);
      lateFeeTotal = roundCurrency(lateFeeTotal + (Number(tx.late_fee) || 0));
      gstTotal = roundCurrency(gstTotal + (Number(tx.gst_amount) || 0));
      oldArrearsCleared = roundCurrency(
        oldArrearsCleared + (Number(tx.old_arrears_paid) || 0)
      );
      currentFeeCleared = roundCurrency(
        currentFeeCleared + (Number(tx.current_fee_paid) || 0)
      );
      if (tx.payment_mode === "split") splitCount += 1;
      if (tx.physical_slip_no) slipsInRange.push(tx.physical_slip_no);
    }

    return {
      id: tx.id,
      receipt_no: tx.receipt_no,
      physical_slip_no: tx.physical_slip_no,
      payment_date: tx.payment_date,
      family_id: tx.family_id,
      family_code: fam?.family_code ?? null,
      party_name: fam?.father_name ?? st?.full_name ?? "Unknown",
      class_label: classLabelByStudent.get(tx.student_id) ?? "—",
      payment_mode: tx.payment_mode,
      cash_amount: cash,
      online_amount: online,
      late_fee: Number(tx.late_fee) || 0,
      gst_amount: Number(tx.gst_amount) || 0,
      old_arrears_paid: Number(tx.old_arrears_paid) || 0,
      current_fee_paid: Number(tx.current_fee_paid) || 0,
      total_amount: total,
      refunded_amount: Number(tx.refunded_amount) || 0,
      reference_no: tx.reference_no,
      status: tx.status,
      collector_name: tx.collected_by
        ? profileMap.get(tx.collected_by) ?? null
        : null,
    };
  });

  let cashRefunds = 0;
  let onlineRefunds = 0;
  let refundsIssued = 0;
  const eodRefundRows: EodRefundRow[] = rangeRefunds.map((r) => {
    const amt = Number(r.refund_amount) || 0;
    refundsIssued = roundCurrency(refundsIssued + amt);
    if (r.refund_mode === "cash") cashRefunds = roundCurrency(cashRefunds + amt);
    else onlineRefunds = roundCurrency(onlineRefunds + amt);

    const parentTx = txById.get(r.transaction_id);
    const fam = r.family_id ? familyMap.get(r.family_id) : undefined;
    const st = r.student_id ? studentMap.get(r.student_id) : undefined;
    return {
      id: r.id,
      transaction_id: r.transaction_id,
      receipt_no: parentTx?.receipt_no ?? "—",
      party_name: fam?.father_name ?? st?.full_name ?? "Unknown",
      refund_amount: amt,
      refund_mode: r.refund_mode,
      reference_no: r.reference_no,
      reason: r.reason,
      refunded_by_name: r.refunded_by
        ? profileMap.get(r.refunded_by) ?? null
        : null,
      created_at: r.created_at,
    };
  });

  const sortedSlips = [...slipsInRange].sort((a, b) => {
    const sa = parsePhysicalSlipSequence(a);
    const sb = parsePhysicalSlipSequence(b);
    if (sa && sb && sa.prefix === sb.prefix) return sa.number - sb.number;
    return a.localeCompare(b);
  });

  // 2. Physical Slip Gap Checker across ALL school transactions (or date-scoped if desired — full sequence prevents false gaps!)
  const slipAudit = runPhysicalSlipAudit({
    transactions: allTx.map((t) => ({
      receipt_no: t.receipt_no,
      physical_slip_no: t.physical_slip_no,
      payment_date: t.payment_date,
      status: t.status,
      cancelled_reason: t.cancelled_reason,
    })),
    requestedPrefix:
      slipPrefixParam !== null ? slipPrefixParam : "__AUTO__",
    requestedStart:
      slipStart !== null && Number.isFinite(slipStart) ? slipStart : null,
    requestedEnd: slipEnd !== null && Number.isFinite(slipEnd) ? slipEnd : null,
  });

  // 3. Class-wise Pivot (from active session family siblings dues)
  const classPivotMap = new Map<
    string,
    {
      classId: string;
      classLabel: string;
      studentCount: number;
      expected: number;
      collected: number;
      pending: number;
    }
  >();
  for (const fam of ledgerData.families) {
    for (const sib of fam.siblings) {
      const cid = sib.class_id ?? "unassigned";
      const label = sib.class_label;
      const entry = classPivotMap.get(cid) ?? {
        classId: cid,
        classLabel: label,
        studentCount: 0,
        expected: 0,
        collected: 0,
        pending: 0,
      };
      entry.studentCount += 1;
      const sibNet = Math.max(0, roundCurrency(sib.dues_total - sib.waived_amount));
      entry.expected = roundCurrency(entry.expected + sibNet);
      entry.collected = roundCurrency(entry.collected + sib.paid_total);
      entry.pending = roundCurrency(entry.pending + sib.pending_due);
      classPivotMap.set(cid, entry);
    }
  }
  const byClass = Array.from(classPivotMap.values())
    .map((c) => ({
      ...c,
      recoveryPct:
        c.expected > 0
          ? Math.min(100, Math.round((c.collected / c.expected) * 1000) / 10)
          : 100,
    }))
    .sort((a, b) => b.pending - a.pending);

  // 4. Village-wise Pivot (from active session families)
  const villagePivotMap = new Map<
    string,
    {
      village: string;
      familyCount: number;
      expected: number;
      collected: number;
      pending: number;
    }
  >();
  for (const fam of ledgerData.families) {
    const village = fam.village || "Unspecified";
    const entry = villagePivotMap.get(village) ?? {
      village,
      familyCount: 0,
      expected: 0,
      collected: 0,
      pending: 0,
    };
    entry.familyCount += 1;
    entry.expected = roundCurrency(entry.expected + fam.net_payable);
    entry.collected = roundCurrency(entry.collected + fam.total_paid);
    entry.pending = roundCurrency(entry.pending + fam.total_pending);
    villagePivotMap.set(village, entry);
  }
  const byVillage = Array.from(villagePivotMap.values())
    .map((v) => ({
      ...v,
      recoveryPct:
        v.expected > 0
          ? Math.min(100, Math.round((v.collected / v.expected) * 1000) / 10)
          : 100,
    }))
    .sort((a, b) => b.pending - a.pending);

  // 5. Monthly Collection Pivot (active session)
  const monthMap = new Map<
    string,
    {
      month: string;
      label: string;
      receiptCount: number;
      cash: number;
      online: number;
      refunds: number;
    }
  >();
  for (const tx of allTx) {
    if (sessionId && tx.academic_session_id !== sessionId) continue;
    if (tx.status === "cancelled") continue;
    const ym = tx.payment_date.slice(0, 7);
    const { cash, online } = getSplit(tx);
    const m = monthMap.get(ym) ?? {
      month: ym,
      label: formatMonthLabel(ym),
      receiptCount: 0,
      cash: 0,
      online: 0,
      refunds: 0,
    };
    m.receiptCount += 1;
    m.cash = roundCurrency(m.cash + cash);
    m.online = roundCurrency(m.online + online);
    monthMap.set(ym, m);
  }
  for (const r of allRefunds) {
    const parentTx = txById.get(r.transaction_id);
    if (sessionId && parentTx && parentTx.academic_session_id !== sessionId) continue;
    const ym = r.created_at.slice(0, 7);
    const m = monthMap.get(ym) ?? {
      month: ym,
      label: formatMonthLabel(ym),
      receiptCount: 0,
      cash: 0,
      online: 0,
      refunds: 0,
    };
    m.refunds = roundCurrency(m.refunds + (Number(r.refund_amount) || 0));
    monthMap.set(ym, m);
  }
  const byMonth = Array.from(monthMap.values())
    .sort((a, b) => b.month.localeCompare(a.month))
    .map((m) => ({
      ...m,
      netTotal: Math.max(0, roundCurrency(m.cash + m.online - m.refunds)),
    }));

  const payload: EodAnalyticsResponse = {
    dateFrom,
    dateTo,
    activeSessionId: sessionId,
    activeSessionName: sessionName,
    eod: {
      receiptCount: rangeTx.length,
      validReceiptCount,
      splitCount,
      cancelledCount,
      refundCount: rangeRefunds.length,
      cashCollected,
      onlineCollected,
      grossCollected,
      lateFeeTotal,
      gstTotal,
      oldArrearsCleared,
      currentFeeCleared,
      refundsIssued,
      cashRefunds,
      onlineRefunds,
      netCollected: Math.max(0, roundCurrency(grossCollected - refundsIssued)),
      netCashInHand: roundCurrency(cashCollected - cashRefunds),
      netOnline: roundCurrency(onlineCollected - onlineRefunds),
      firstSlip: sortedSlips[0] ?? null,
      lastSlip: sortedSlips[sortedSlips.length - 1] ?? null,
      receipts: eodReceipts,
      refunds: eodRefundRows,
    },
    slipAudit,
    pivots: {
      byClass,
      byVillage,
      byMonth,
    },
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: PRIVATE_CACHE_HEADERS,
  });
}
