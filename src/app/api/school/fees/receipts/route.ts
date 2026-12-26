import { NextResponse } from "next/server";
import {
  requireSchoolUser,
  resolvePrefetchedSession,
} from "@/lib/auth/require-school-user";
import { roundCurrency } from "@/lib/fees/calc";
import { isValidIsoDate } from "@/lib/super-admin/validation";
import type {
  FeeTransactionRecord,
  ReceiptListItem,
  ReceiptsListResponse,
} from "@/types/fees";

const FEE_ROLES = ["school_admin", "accountant"] as const;
const PRIVATE_CACHE_HEADERS = {
  "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
};

export async function GET(request: Request) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const paymentMode = (searchParams.get("paymentMode") ?? "all")
    .trim()
    .toLowerCase();
  const statusFilter = (searchParams.get("status") ?? "all").trim().toLowerCase();
  const dateFrom = (searchParams.get("dateFrom") ?? "").trim();
  const dateTo = (searchParams.get("dateTo") ?? "").trim();
  const page = Math.max(
    1,
    Number.parseInt(searchParams.get("page") ?? "1", 10) || 1
  );
  const limitParam = searchParams.get("limit") ?? searchParams.get("pageSize");
  const limit = limitParam
    ? Math.min(200, Math.max(10, Number.parseInt(limitParam, 10) || 100))
    : 100;
  const schoolId = auth.school.id;

  const sessionRes = resolvePrefetchedSession(
    auth.sessions,
    auth.activeSession,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  if (!sessionRes.session) {
    const empty: ReceiptsListResponse = {
      receipts: [],
      summary: {
        totalCollected: 0,
        grossCollected: 0,
        cashTotal: 0,
        upiTotal: 0,
        bankOtherTotal: 0,
        onlineTotal: 0,
        splitCount: 0,
        refundedTotal: 0,
        cancelledCount: 0,
      },
      activeSessionId: null,
      activeSessionName: null,
    };
    return NextResponse.json(empty, {
      status: 200,
      headers: PRIVATE_CACHE_HEADERS,
    });
  }
  const sessionId = sessionRes.session.id;

  let txQuery = auth.supabase
    .from("fee_transactions")
    .select(
      "id, school_id, academic_session_id, student_id, family_id, receipt_no, payment_date, total_amount, payment_mode, cash_amount, online_amount, late_fee, gst_amount, old_arrears_paid, current_fee_paid, physical_slip_no, installment_label, refunded_amount, allocation_breakdown, reference_no, remarks, collected_by, status, cancelled_at, cancelled_by, cancelled_reason, created_at"
    )
    .eq("school_id", schoolId)
    .eq("academic_session_id", sessionId)
    .order("payment_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (dateFrom && isValidIsoDate(dateFrom)) {
    txQuery = txQuery.gte("payment_date", dateFrom);
  }
  if (dateTo && isValidIsoDate(dateTo)) {
    txQuery = txQuery.lte("payment_date", dateTo);
  }

  // Single parallel wave — collapses Wave 1 + Wave 2
  const [studentsRes, familiesRes, classesRes, collectorsRes, txRes, enrollRes] =
    await Promise.all([
      auth.supabase
        .from("students")
        .select("id, full_name, admission_no, phone")
        .eq("school_id", schoolId)
        .returns<{ id: string; full_name: string; admission_no: string; phone: string }[]>(),
      auth.supabase
        .from("families")
        .select("id, family_code, father_name, primary_phone, whatsapp_number")
        .eq("school_id", schoolId)
        .returns<
          {
            id: string;
            family_code: string;
            father_name: string;
            primary_phone: string;
            whatsapp_number: string | null;
          }[]
        >(),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string; section: string }[]>(),
      auth.supabase
        .from("user_profiles")
        .select("id, full_name")
        .eq("school_id", schoolId)
        .returns<{ id: string; full_name: string }[]>(),
      txQuery.returns<FeeTransactionRecord[]>(),
      auth.supabase
        .from("student_enrollments")
        .select("student_id, class_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .returns<{ student_id: string; class_id: string }[]>(),
    ]);

  if (txRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch receipts: ${txRes.error.message}` },
      { status: 500 }
    );
  }

  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
  const familyMap = new Map((familiesRes.data ?? []).map((f) => [f.id, f]));
  const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
  const classLabelByStudent = new Map<string, string>();
  for (const e of enrollRes.data ?? []) {
    const cls = classMap.get(e.class_id);
    if (cls) classLabelByStudent.set(e.student_id, `${cls.name} - ${cls.section}`);
  }
  const collectorMap = new Map(
    (collectorsRes.data ?? []).map((p) => [p.id, p.full_name])
  );

  const enriched: ReceiptListItem[] = (txRes.data ?? [])
    .map((tx) => {
      const st = studentMap.get(tx.student_id);
      const fam = tx.family_id ? familyMap.get(tx.family_id) : undefined;
      const totalAmt = Number(tx.total_amount) || 0;
      let cashAmt = Number(tx.cash_amount) || 0;
      let onlineAmt = Number(tx.online_amount) || 0;
      if (cashAmt === 0 && onlineAmt === 0 && totalAmt > 0) {
        if (tx.payment_mode === "cash") cashAmt = totalAmt;
        else onlineAmt = totalAmt;
      }

      return {
        ...tx,
        total_amount: totalAmt,
        cash_amount: cashAmt,
        online_amount: onlineAmt,
        late_fee: Number(tx.late_fee) || 0,
        gst_amount: Number(tx.gst_amount) || 0,
        old_arrears_paid: Number(tx.old_arrears_paid) || 0,
        current_fee_paid: Number(tx.current_fee_paid) || 0,
        refunded_amount: Number(tx.refunded_amount) || 0,
        student_name: st?.full_name ?? fam?.father_name ?? "Unknown",
        admission_no: st?.admission_no ?? "",
        class_label: classLabelByStudent.get(tx.student_id) ?? "—",
        collector_name: tx.collected_by
          ? collectorMap.get(tx.collected_by) ?? null
          : null,
        family_code: fam?.family_code ?? null,
        father_name: fam?.father_name ?? null,
        phone: fam?.whatsapp_number || fam?.primary_phone || st?.phone || null,
      };
    })
    .filter((item) => {
      if (paymentMode !== "all" && item.payment_mode !== paymentMode) {
        return false;
      }
      if (statusFilter !== "all" && item.status !== statusFilter) {
        return false;
      }
      if (search) {
        const hay = `${item.receipt_no} ${item.physical_slip_no ?? ""} ${
          item.student_name
        } ${item.father_name ?? ""} ${item.family_code ?? ""} ${
          item.admission_no
        } ${item.reference_no ?? ""}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

  let grossCollected = 0;
  let cashTotal = 0;
  let upiTotal = 0;
  let bankOtherTotal = 0;
  let onlineTotal = 0;
  let splitCount = 0;
  let refundedTotal = 0;
  let cancelledCount = 0;

  for (const r of enriched) {
    if (r.status === "cancelled") {
      cancelledCount += 1;
      continue;
    }
    grossCollected = roundCurrency(grossCollected + r.total_amount);
    cashTotal = roundCurrency(cashTotal + (r.cash_amount ?? 0));
    onlineTotal = roundCurrency(onlineTotal + (r.online_amount ?? 0));
    refundedTotal = roundCurrency(refundedTotal + (r.refunded_amount ?? 0));

    if (r.payment_mode === "split") {
      splitCount += 1;
    } else if (r.payment_mode === "upi") {
      upiTotal = roundCurrency(upiTotal + r.total_amount);
    } else if (r.payment_mode !== "cash") {
      bankOtherTotal = roundCurrency(bankOtherTotal + r.total_amount);
    }
  }

  const total = enriched.length;
  const start = (page - 1) * limit;
  const paged = enriched.slice(start, start + limit);

  const response: ReceiptsListResponse & {
    total: number;
    page: number;
    limit: number;
  } = {
    receipts: paged,
    total,
    page,
    limit,
    summary: {
      totalCollected: Math.max(0, roundCurrency(grossCollected - refundedTotal)),
      grossCollected,
      cashTotal,
      upiTotal,
      bankOtherTotal,
      onlineTotal,
      splitCount,
      refundedTotal,
      cancelledCount,
    },
    activeSessionId: sessionId,
    activeSessionName: sessionRes.session.name,
  };

  return NextResponse.json(response, {
    status: 200,
    headers: PRIVATE_CACHE_HEADERS,
  });
}
