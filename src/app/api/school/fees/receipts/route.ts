import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { roundCurrency } from "@/lib/fees/calc";
import { isValidIsoDate } from "@/lib/super-admin/validation";
import type {
  FeeTransactionRecord,
  ReceiptListItem,
  ReceiptsListResponse,
} from "@/types/fees";

const FEE_ROLES = ["school_admin", "accountant"] as const;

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
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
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
        cashTotal: 0,
        upiTotal: 0,
        bankOtherTotal: 0,
        cancelledCount: 0,
      },
      activeSessionId: null,
      activeSessionName: null,
    };
    return NextResponse.json(empty, { status: 200 });
  }
  const sessionId = sessionRes.session.id;

  let txQuery = auth.supabase
    .from("fee_transactions")
    .select(
      "id, school_id, academic_session_id, student_id, family_id, receipt_no, payment_date, total_amount, payment_mode, reference_no, remarks, collected_by, status, cancelled_at, cancelled_by, cancelled_reason, created_at"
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

  const [txRes, studentsRes, enrollRes, classesRes, collectorsRes] =
    await Promise.all([
      txQuery.returns<FeeTransactionRecord[]>(),
      auth.supabase
        .from("students")
        .select("id, full_name, admission_no")
        .eq("school_id", schoolId)
        .returns<{ id: string; full_name: string; admission_no: string }[]>(),
      auth.supabase
        .from("student_enrollments")
        .select("student_id, class_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .returns<{ student_id: string; class_id: string }[]>(),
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
    ]);

  if (txRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch receipts: ${txRes.error.message}` },
      { status: 500 }
    );
  }

  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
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
      return {
        ...tx,
        total_amount: Number(tx.total_amount),
        student_name: st?.full_name ?? "Unknown",
        admission_no: st?.admission_no ?? "",
        class_label: classLabelByStudent.get(tx.student_id) ?? "—",
        collector_name: tx.collected_by
          ? collectorMap.get(tx.collected_by) ?? null
          : null,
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
        const hay = `${item.receipt_no} ${item.student_name} ${item.admission_no} ${
          item.reference_no ?? ""
        }`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

  let totalCollected = 0;
  let cashTotal = 0;
  let upiTotal = 0;
  let bankOtherTotal = 0;
  let cancelledCount = 0;

  for (const r of enriched) {
    if (r.status === "cancelled") {
      cancelledCount += 1;
      continue;
    }
    if (r.status === "completed") {
      totalCollected = roundCurrency(totalCollected + r.total_amount);
      if (r.payment_mode === "cash") {
        cashTotal = roundCurrency(cashTotal + r.total_amount);
      } else if (r.payment_mode === "upi") {
        upiTotal = roundCurrency(upiTotal + r.total_amount);
      } else {
        bankOtherTotal = roundCurrency(bankOtherTotal + r.total_amount);
      }
    }
  }

  const response: ReceiptsListResponse = {
    receipts: enriched,
    summary: {
      totalCollected,
      cashTotal,
      upiTotal,
      bankOtherTotal,
      cancelledCount,
    },
    activeSessionId: sessionId,
    activeSessionName: sessionRes.session.name,
  };

  return NextResponse.json(response, { status: 200 });
}
