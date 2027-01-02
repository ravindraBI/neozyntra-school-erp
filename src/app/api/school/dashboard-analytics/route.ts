import { NextResponse } from "next/server";
import {
  requireSchoolUser,
  resolvePrefetchedSession,
} from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { roundCurrency } from "@/lib/fees/calc";
import { fetchAllPaged } from "@/lib/supabase/pagination";
import { addDaysToDateString } from "@/lib/super-admin/validation";
import { getDayOfWeekFromIsoDate } from "@/lib/timetable/helpers";
import type { DashboardAnalyticsResponse } from "@/types/analytics";

function formatDayShortLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
  }).format(dt);
}

function getLastNCalendarDays(todayIst: string, n: number): string[] {
  const dates: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    dates.push(addDaysToDateString(todayIst, -i));
  }
  return dates;
}

function getLastNWorkingDays(todayIst: string, n: number): string[] {
  const dates: string[] = [];
  let offset = 0;
  while (dates.length < n && offset < 21) {
    const d = addDaysToDateString(todayIst, -offset);
    if (getDayOfWeekFromIsoDate(d) !== 0) {
      dates.push(d);
    }
    offset += 1;
  }
  return dates.reverse();
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = auth.school.id;
  const todayIst = getTodayDateString();

  const last7Days = getLastNCalendarDays(todayIst, 7);
  const feeStart = last7Days[0];
  const last7WorkingDays = getLastNWorkingDays(todayIst, 7);
  const attStart = last7WorkingDays[0];

  const activeSession = resolvePrefetchedSession(
    auth.sessions,
    auth.activeSession,
    searchParams.get("sessionId")
  ).session;

  // Single parallel wave using pre-joined activeSession
  const [txRes, duesRes, attRes] = await Promise.all([
    fetchAllPaged<{ payment_date: string; payment_mode: string; total_amount: number }>(
      (from, to) =>
        auth.supabase
          .from("fee_transactions")
          .select("payment_date, payment_mode, total_amount")
          .eq("school_id", schoolId)
          .eq("status", "completed")
          .gte("payment_date", feeStart)
          .lte("payment_date", todayIst)
          .order("id", { ascending: true })
          .range(from, to)
    ),
    activeSession
      ? fetchAllPaged<{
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
            .eq("academic_session_id", activeSession.id)
            .order("id", { ascending: true })
            .range(from, to)
        )
      : Promise.resolve({
          data: [] as {
            base_amount: number;
            concession_amount: number;
            net_amount: number | null;
            paid_amount: number;
            status: string;
          }[],
          error: null,
        }),
    activeSession
      ? fetchAllPaged<{ attendance_date: string; status: string }>((from, to) =>
          auth.supabase
            .from("student_attendance")
            .select("attendance_date, status")
            .eq("school_id", schoolId)
            .eq("academic_session_id", activeSession.id)
            .gte("attendance_date", attStart)
            .lte("attendance_date", todayIst)
            .order("id", { ascending: true })
            .range(from, to)
        )
      : Promise.resolve({
          data: [] as { attendance_date: string; status: string }[],
          error: null,
        }),
  ]);

  if (duesRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch fee recovery dues: ${duesRes.error.message}` },
      { status: 500 }
    );
  }

  // Fee Collection Trend (last 7 days IST)
  const feeByDate = new Map<string, { cash: number; digital: number }>();
  for (const d of last7Days) {
    feeByDate.set(d, { cash: 0, digital: 0 });
  }
  for (const tx of txRes.data ?? []) {
    const bucket = feeByDate.get(tx.payment_date);
    if (!bucket) continue;
    const amt = Number(tx.total_amount) || 0;
    if (tx.payment_mode === "cash") {
      bucket.cash = roundCurrency(bucket.cash + amt);
    } else {
      bucket.digital = roundCurrency(bucket.digital + amt);
    }
  }
  const feeTrend = last7Days.map((date) => {
    const bucket = feeByDate.get(date) ?? { cash: 0, digital: 0 };
    return {
      date,
      label: formatDayShortLabel(date),
      cash: bucket.cash,
      digital: bucket.digital,
      total: roundCurrency(bucket.cash + bucket.digital),
    };
  });

  // Fee Recovery Overview
  let totalBilled = 0;
  let totalCollected = 0;
  let totalPending = 0;
  for (const row of duesRes.data ?? []) {
    const net =
      row.net_amount !== null && row.net_amount !== undefined
        ? Number(row.net_amount)
        : roundCurrency(Number(row.base_amount) - Number(row.concession_amount));
    const paid = Number(row.paid_amount) || 0;
    if (row.status !== "waived") {
      totalBilled = roundCurrency(totalBilled + net);
    }
    totalCollected = roundCurrency(totalCollected + paid);
    if (row.status === "unpaid" || row.status === "partial") {
      totalPending = roundCurrency(totalPending + Math.max(0, net - paid));
    }
  }
  const recoveryPct =
    totalBilled > 0 ? Math.min(100, Math.round((totalCollected / totalBilled) * 100)) : 0;

  // Attendance Trend (last 7 working days)
  const attByDate = new Map<string, { weighted: number; marked: number }>();
  for (const d of last7WorkingDays) {
    attByDate.set(d, { weighted: 0, marked: 0 });
  }
  for (const a of attRes.data ?? []) {
    const bucket = attByDate.get(a.attendance_date);
    if (!bucket) continue;
    bucket.marked += 1;
    if (a.status === "present" || a.status === "late") bucket.weighted += 1;
    else if (a.status === "half_day") bucket.weighted += 0.5;
  }
  const attendanceTrend = last7WorkingDays.map((date) => {
    const bucket = attByDate.get(date) ?? { weighted: 0, marked: 0 };
    return {
      date,
      label: formatDayShortLabel(date),
      pct:
        bucket.marked > 0
          ? Math.round((bucket.weighted / bucket.marked) * 100)
          : null,
      present: Math.round(bucket.weighted),
      marked: bucket.marked,
    };
  });

  const payload: DashboardAnalyticsResponse = {
    activeSessionId: activeSession?.id ?? null,
    activeSessionName: activeSession?.name ?? null,
    feeTrend,
    feeRecovery: {
      totalBilled,
      totalCollected,
      totalPending,
      recoveryPct,
    },
    attendanceTrend,
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
    },
  });
}
