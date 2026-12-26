import { NextResponse } from "next/server";
import {
  requirePortalSession,
  resolveAuthorizedPortalChild,
} from "@/lib/auth/portal-session";
import {
  computeAttendancePercentage,
  getCurrentIstMonth,
} from "@/lib/attendance/format";
import { getMonthDateBounds, isValidYearMonth } from "@/lib/attendance/validation";
import type { PortalAttendanceResponse } from "@/types/portal";

const NO_CACHE = { "Cache-Control": "private, no-store" };

function tally(rows: { status: string }[]) {
  let present = 0;
  let absent = 0;
  let half_day = 0;
  let leave = 0;
  let late = 0;
  for (const r of rows) {
    if (r.status === "present") present += 1;
    else if (r.status === "absent") absent += 1;
    else if (r.status === "half_day") half_day += 1;
    else if (r.status === "leave") leave += 1;
    else if (r.status === "late") late += 1;
  }
  const marked_days = present + absent + half_day + leave + late;
  return {
    present,
    absent,
    half_day,
    leave,
    late,
    marked_days,
    percentage: computeAttendancePercentage({
      present,
      late,
      half_day,
      markedDays: marked_days,
    }),
  };
}

export async function GET(request: Request) {
  const auth = await requirePortalSession();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const resolved = resolveAuthorizedPortalChild(
    auth.ctx,
    searchParams.get("studentId")
  );
  if (!resolved.ok) return resolved.response;

  const monthParam = (searchParams.get("month") ?? "").trim() || getCurrentIstMonth();
  if (!isValidYearMonth(monthParam)) {
    return NextResponse.json(
      { error: "month must be a valid YYYY-MM value." },
      { status: 400 }
    );
  }

  const { startDate, endDate, daysInMonth } = getMonthDateBounds(monthParam);
  const { supabaseAdmin, school, activeSession } = auth.ctx;
  const child = resolved.child;

  if (!activeSession) {
    const empty: PortalAttendanceResponse = {
      month: monthParam,
      studentId: child.id,
      daysInMonth,
      monthSummary: tally([]),
      sessionSummary: tally([]),
      records: [],
      holidays: [],
    };
    return NextResponse.json(empty, { status: 200, headers: NO_CACHE });
  }

  const [monthRes, sessionRes, holidaysRes] = await Promise.all([
    supabaseAdmin
      .from("student_attendance")
      .select("attendance_date, status, remarks")
      .eq("school_id", school.id)
      .eq("academic_session_id", activeSession.id)
      .eq("student_id", child.id)
      .gte("attendance_date", startDate)
      .lte("attendance_date", endDate)
      .order("attendance_date", { ascending: true })
      .returns<{ attendance_date: string; status: string; remarks: string | null }[]>(),
    supabaseAdmin
      .from("student_attendance")
      .select("status")
      .eq("school_id", school.id)
      .eq("academic_session_id", activeSession.id)
      .eq("student_id", child.id)
      .returns<{ status: string }[]>(),
    supabaseAdmin
      .from("school_calendar")
      .select("title, event_type, start_date, end_date, audience")
      .eq("school_id", school.id)
      .eq("academic_session_id", activeSession.id)
      .in("event_type", ["holiday", "vacation"])
      .lte("start_date", endDate)
      .gte("end_date", startDate)
      .returns<
        {
          title: string;
          event_type: string;
          start_date: string;
          end_date: string;
          audience: string;
        }[]
      >(),
  ]);

  if (monthRes.error || sessionRes.error) {
    return NextResponse.json(
      { error: "Unable to load attendance records right now." },
      { status: 500 }
    );
  }

  const monthRows = monthRes.data ?? [];
  const holidays = (holidaysRes.data ?? [])
    .filter((h) => h.audience !== "teachers" && h.audience !== "staff")
    .map((h) => ({
      title: h.title,
      event_type: h.event_type,
      start_date: h.start_date,
      end_date: h.end_date,
    }));

  const payload: PortalAttendanceResponse = {
    month: monthParam,
    studentId: child.id,
    daysInMonth,
    monthSummary: tally(monthRows),
    sessionSummary: tally(sessionRes.data ?? []),
    records: monthRows.map((r) => ({
      date: r.attendance_date,
      status: r.status,
      remarks: r.remarks,
    })),
    holidays,
  };

  return NextResponse.json(payload, { status: 200, headers: NO_CACHE });
}
