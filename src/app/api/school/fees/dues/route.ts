import { NextResponse } from "next/server";
import {
  requireSchoolUser,
  resolvePrefetchedSession,
} from "@/lib/auth/require-school-user";
import { roundCurrency } from "@/lib/fees/calc";
import { fetchAllPaged } from "@/lib/supabase/pagination";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { FeesSummaryStats, StudentFeeDueItem } from "@/types/fees";

const FEE_ROLES = ["school_admin", "accountant"] as const;
const PRIVATE_CACHE_HEADERS = {
  "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
};

interface RawDueRow {
  id: string;
  school_id: string;
  academic_session_id: string;
  student_id: string;
  fee_head_id: string;
  billing_period: string;
  due_date: string;
  base_amount: number;
  concession_amount: number;
  net_amount: number | null;
  paid_amount: number;
  status: string;
  remarks: string | null;
  created_at: string;
  updated_at: string;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const classId = (searchParams.get("classId") ?? "").trim();
  const studentId = (searchParams.get("studentId") ?? "").trim();
  const billingPeriod = (searchParams.get("billingPeriod") ?? "").trim();
  const statusFilter = (searchParams.get("status") ?? "").trim().toLowerCase();
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
  const summaryOnly = searchParams.get("summaryOnly") === "true";
  const schoolId = auth.school.id;

  const emptySummary: FeesSummaryStats = {
    totalDues: 0,
    pendingCount: 0,
    unpaidCount: 0,
    partialCount: 0,
    paidCount: 0,
    waivedCount: 0,
    totalNetAmount: 0,
    totalPaidAmount: 0,
    totalPendingAmount: 0,
  };

  if (summaryOnly) {
    const sessionRes = resolvePrefetchedSession(
      auth.sessions,
      auth.activeSession,
      searchParams.get("sessionId")
    );
    if (sessionRes.error) {
      return NextResponse.json({ error: sessionRes.error }, { status: 400 });
    }
    if (!sessionRes.session) {
      return NextResponse.json(
        {
          summary: emptySummary,
          activeSessionId: null,
          activeSessionName: null,
        },
        { status: 200, headers: PRIVATE_CACHE_HEADERS }
      );
    }

    const sessionId = sessionRes.session.id;
    const { data: rows, error: sumErr } = await fetchAllPaged<{
      base_amount: number;
      concession_amount: number;
      net_amount: number | null;
      paid_amount: number;
      status: string;
    }>((from, to) =>
      auth.supabase
        .from("student_fee_dues")
        .select("base_amount, concession_amount, net_amount, paid_amount, status")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .order("id", { ascending: true })
        .range(from, to)
    );

    if (sumErr) {
      return NextResponse.json(
        { error: `Failed to fetch fee summary: ${sumErr.message}` },
        { status: 500 }
      );
    }

    const summary: FeesSummaryStats = { ...emptySummary };
    for (const row of rows ?? []) {
      const base = Number(row.base_amount);
      const concession = Number(row.concession_amount);
      const net =
        row.net_amount !== null && row.net_amount !== undefined
          ? Number(row.net_amount)
          : roundCurrency(base - concession);
      const paid = Number(row.paid_amount);
      const balance = Math.max(0, roundCurrency(net - paid));

      summary.totalDues += 1;
      summary.totalNetAmount = roundCurrency(summary.totalNetAmount + net);
      summary.totalPaidAmount = roundCurrency(summary.totalPaidAmount + paid);

      if (row.status === "unpaid") {
        summary.unpaidCount += 1;
        summary.pendingCount += 1;
        summary.totalPendingAmount = roundCurrency(
          summary.totalPendingAmount + balance
        );
      } else if (row.status === "partial") {
        summary.partialCount += 1;
        summary.pendingCount += 1;
        summary.totalPendingAmount = roundCurrency(
          summary.totalPendingAmount + balance
        );
      } else if (row.status === "paid") {
        summary.paidCount += 1;
      } else if (row.status === "waived") {
        summary.waivedCount += 1;
      }
    }

    return NextResponse.json(
      {
        summary,
        activeSessionId: sessionId,
        activeSessionName: sessionRes.session.name,
      },
      { status: 200, headers: PRIVATE_CACHE_HEADERS }
    );
  }

  const page = Math.max(
    1,
    Number.parseInt(searchParams.get("page") ?? "1", 10) || 1
  );
  const limitParam = searchParams.get("limit") ?? searchParams.get("pageSize");
  const limit = limitParam
    ? Math.min(500, Math.max(10, Number.parseInt(limitParam, 10) || 100))
    : 100;

  const sessionRes = resolvePrefetchedSession(
    auth.sessions,
    auth.activeSession,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  if (!sessionRes.session) {
    return NextResponse.json(
      {
        dues: [],
        billingPeriods: [],
        summary: emptySummary,
        activeSessionId: null,
        activeSessionName: null,
      },
      { status: 200, headers: PRIVATE_CACHE_HEADERS }
    );
  }

  const sessionId = sessionRes.session.id;

  // Single parallel wave with deterministic pagination past 1,000 rows
  const [studentsRes, classesRes, headsRes, duesRes, enrollRes] =
    await Promise.all([
      fetchAllPaged<{ id: string; full_name: string; admission_no: string }>(
        (from, to) =>
          auth.supabase
            .from("students")
            .select("id, full_name, admission_no")
            .eq("school_id", schoolId)
            .order("id", { ascending: true })
            .range(from, to)
      ),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string; section: string }[]>(),
      auth.supabase
        .from("fee_heads")
        .select("id, name")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string }[]>(),
      fetchAllPaged<RawDueRow>((from, to) => {
        let q = auth.supabase
          .from("student_fee_dues")
          .select(
            "id, school_id, academic_session_id, student_id, fee_head_id, billing_period, due_date, base_amount, concession_amount, net_amount, paid_amount, status, remarks, created_at, updated_at"
          )
          .eq("school_id", schoolId)
          .eq("academic_session_id", sessionId)
          .order("due_date", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id", { ascending: true });
        if (studentId && isValidUuid(studentId)) {
          q = q.eq("student_id", studentId);
        }
        return q.range(from, to);
      }),
      fetchAllPaged<{ student_id: string; class_id: string }>((from, to) =>
        auth.supabase
          .from("student_enrollments")
          .select("student_id, class_id")
          .eq("school_id", schoolId)
          .eq("academic_session_id", sessionId)
          .order("id", { ascending: true })
          .range(from, to)
      ),
    ]);

  if (duesRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch fee dues: ${duesRes.error.message}` },
      { status: 500 }
    );
  }

  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
  const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
  const enrollClassMap = new Map<string, { id: string; label: string }>();
  for (const e of enrollRes.data ?? []) {
    const cls = classMap.get(e.class_id);
    if (cls) {
      enrollClassMap.set(e.student_id, {
        id: cls.id,
        label: `${cls.name} - ${cls.section}`,
      });
    }
  }
  const headMap = new Map((headsRes.data ?? []).map((h) => [h.id, h.name]));

  const periodSet = new Set<string>();
  const summary: FeesSummaryStats = {
    totalDues: 0,
    pendingCount: 0,
    unpaidCount: 0,
    partialCount: 0,
    paidCount: 0,
    waivedCount: 0,
    totalNetAmount: 0,
    totalPaidAmount: 0,
    totalPendingAmount: 0,
  };

  const allItems: StudentFeeDueItem[] = (duesRes.data ?? []).map((row) => {
    periodSet.add(row.billing_period);
    const base = Number(row.base_amount);
    const concession = Number(row.concession_amount);
    const net =
      row.net_amount !== null && row.net_amount !== undefined
        ? Number(row.net_amount)
        : roundCurrency(base - concession);
    const paid = Number(row.paid_amount);
    const balance = Math.max(0, roundCurrency(net - paid));

    summary.totalDues += 1;
    summary.totalNetAmount = roundCurrency(summary.totalNetAmount + net);
    summary.totalPaidAmount = roundCurrency(summary.totalPaidAmount + paid);

    if (row.status === "unpaid") {
      summary.unpaidCount += 1;
      summary.pendingCount += 1;
      summary.totalPendingAmount = roundCurrency(
        summary.totalPendingAmount + balance
      );
    } else if (row.status === "partial") {
      summary.partialCount += 1;
      summary.pendingCount += 1;
      summary.totalPendingAmount = roundCurrency(
        summary.totalPendingAmount + balance
      );
    } else if (row.status === "paid") {
      summary.paidCount += 1;
    } else if (row.status === "waived") {
      summary.waivedCount += 1;
    }

    const st = studentMap.get(row.student_id);
    const clsInfo = enrollClassMap.get(row.student_id);

    return {
      id: row.id,
      school_id: row.school_id,
      academic_session_id: row.academic_session_id,
      student_id: row.student_id,
      fee_head_id: row.fee_head_id,
      billing_period: row.billing_period,
      due_date: row.due_date,
      base_amount: base,
      concession_amount: concession,
      net_amount: net,
      paid_amount: paid,
      balance_amount: balance,
      status: row.status,
      remarks: row.remarks,
      created_at: row.created_at,
      updated_at: row.updated_at,
      student_name: st?.full_name ?? "Unknown",
      admission_no: st?.admission_no ?? "",
      class_id: clsInfo?.id ?? null,
      class_label: clsInfo?.label ?? "—",
      fee_head_name: headMap.get(row.fee_head_id) ?? "Unknown",
    };
  });

  const filtered = allItems.filter((item) => {
    if (classId && classId !== "all" && item.class_id !== classId) {
      return false;
    }
    if (
      billingPeriod &&
      billingPeriod !== "all" &&
      item.billing_period !== billingPeriod
    ) {
      return false;
    }
    if (statusFilter && statusFilter !== "all" && item.status !== statusFilter) {
      return false;
    }
    if (search) {
      const hay = `${item.student_name} ${item.admission_no} ${item.fee_head_name} ${item.billing_period}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const start = (page - 1) * limit;
  return NextResponse.json(
    {
      dues: filtered.slice(start, start + limit),
      totalMatching: filtered.length,
      page,
      limit,
      billingPeriods: Array.from(periodSet).sort(),
      summary,
      activeSessionId: sessionId,
      activeSessionName: sessionRes.session.name,
    },
    { status: 200, headers: PRIVATE_CACHE_HEADERS }
  );
}
