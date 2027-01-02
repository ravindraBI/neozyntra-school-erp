import { NextResponse } from "next/server";
import {
  requireSchoolUser,
  resolvePrefetchedSession,
} from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { roundCurrency } from "@/lib/fees/calc";
import { computeActiveClassEnrollmentCounts } from "@/lib/school/reconcile";
import { fetchAllPaged } from "@/lib/supabase/pagination";
import { getDayOfWeekFromIsoDate } from "@/lib/timetable/helpers";
import type {
  ClassStrengthItem,
  DashboardStatsResponse,
} from "@/types/students";

const PRIVATE_CACHE_HEADERS = {
  "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
};

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = auth.school.id;
  const todayIst = getTodayDateString();
  const todayDayOfWeek = getDayOfWeekFromIsoDate(todayIst);
  const monthStart = `${todayIst.slice(0, 7)}-01`;

  // Zero extra DB round-trip: academic_sessions already joined in requireSchoolUser()
  const sessionRes = resolvePrefetchedSession(
    auth.sessions,
    auth.activeSession,
    searchParams.get("sessionId")
  );
  const activeSession = sessionRes.session;
  const checkTodayTimetable =
    Boolean(activeSession) && todayDayOfWeek >= 1 && todayDayOfWeek <= 6;

  // Single parallel wave — RLS enforced via auth.supabase
  const [
    studentsRes,
    familiesRes,
    teachersRes,
    classesRes,
    monthTxRes,
    staffAttRes,
    enrollRes,
    pendingDuesRes,
    studentAttRes,
    ttTodayRes,
    subsTodayRes,
    examsRes,
    examSchedRes,
    examMarksRes,
  ] = await Promise.all([
    fetchAllPaged<{
      id: string;
      status: string;
      gender: string | null;
      family_id: string | null;
    }>((from, to) =>
      auth.supabase
        .from("students")
        .select("id, status, gender, family_id")
        .eq("school_id", schoolId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllPaged<{
      id: string;
      old_fees_arrears: number | null;
      old_arrears_paid: number | null;
      concession_amount: number | null;
    }>((from, to) =>
      auth.supabase
        .from("families")
        .select("id, old_fees_arrears, old_arrears_paid, concession_amount")
        .eq("school_id", schoolId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    auth.supabase
      .from("teachers")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("is_active", true),
    auth.supabase
      .from("classes")
      .select("id, name, section, wing")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<{ id: string; name: string; section: string; wing: string | null }[]>(),
    fetchAllPaged<{
      payment_date: string;
      payment_mode: string;
      total_amount: number;
      cash_amount: number | null;
      online_amount: number | null;
    }>((from, to) =>
      auth.supabase
        .from("fee_transactions")
        .select("payment_date, payment_mode, total_amount, cash_amount, online_amount")
        .eq("school_id", schoolId)
        .eq("status", "completed")
        .gte("payment_date", monthStart)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    auth.supabase
      .from("staff_attendance")
      .select("teacher_id, status")
      .eq("school_id", schoolId)
      .eq("attendance_date", todayIst)
      .returns<{ teacher_id: string; status: string }[]>(),
    activeSession
      ? fetchAllPaged<{
          student_id: string;
          class_id: string;
          enrollment_status: string | null;
        }>((from, to) =>
          auth.supabase
            .from("student_enrollments")
            .select("student_id, class_id, enrollment_status")
            .eq("school_id", schoolId)
            .eq("academic_session_id", activeSession.id)
            .eq("enrollment_status", "active")
            .order("id", { ascending: true })
            .range(from, to)
        )
      : Promise.resolve({
          data: [] as {
            student_id: string;
            class_id: string;
            enrollment_status: string | null;
          }[],
          error: null,
        }),
    activeSession
      ? fetchAllPaged<{
          student_id: string;
          due_date: string;
          base_amount: number;
          concession_amount: number;
          net_amount: number | null;
          paid_amount: number;
        }>((from, to) =>
          auth.supabase
            .from("student_fee_dues")
            .select(
              "student_id, due_date, base_amount, concession_amount, net_amount, paid_amount"
            )
            .eq("school_id", schoolId)
            .eq("academic_session_id", activeSession.id)
            .in("status", ["unpaid", "partial"])
            .order("id", { ascending: true })
            .range(from, to)
        )
      : Promise.resolve({
          data: [] as {
            student_id: string;
            due_date: string;
            base_amount: number;
            concession_amount: number;
            net_amount: number | null;
            paid_amount: number;
          }[],
          error: null,
        }),
    activeSession
      ? fetchAllPaged<{ class_id: string; status: string }>((from, to) =>
          auth.supabase
            .from("student_attendance")
            .select("class_id, status")
            .eq("school_id", schoolId)
            .eq("academic_session_id", activeSession.id)
            .eq("attendance_date", todayIst)
            .order("id", { ascending: true })
            .range(from, to)
        )
      : Promise.resolve({
          data: [] as { class_id: string; status: string }[],
          error: null,
        }),
    checkTodayTimetable && activeSession
      ? auth.supabase
          .from("timetable_entries")
          .select("period_id, class_id, teacher_id")
          .eq("school_id", schoolId)
          .eq("academic_session_id", activeSession.id)
          .eq("day_of_week", todayDayOfWeek)
          .returns<
            { period_id: string; class_id: string; teacher_id: string }[]
          >()
      : Promise.resolve({
          data: [] as {
            period_id: string;
            class_id: string;
            teacher_id: string;
          }[],
        }),
    checkTodayTimetable && activeSession
      ? auth.supabase
          .from("substitutions")
          .select("period_id, class_id")
          .eq("school_id", schoolId)
          .eq("academic_session_id", activeSession.id)
          .eq("substitution_date", todayIst)
          .returns<{ period_id: string; class_id: string }[]>()
      : Promise.resolve({ data: [] as { period_id: string; class_id: string }[] }),
    activeSession
      ? auth.supabase
          .from("exams")
          .select("id, name, status, start_date, created_at")
          .eq("school_id", schoolId)
          .eq("academic_session_id", activeSession.id)
          .order("start_date", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false })
          .returns<
            {
              id: string;
              name: string;
              status: string;
              start_date: string | null;
              created_at: string;
            }[]
          >()
      : Promise.resolve({
          data: [] as {
            id: string;
            name: string;
            status: string;
            start_date: string | null;
            created_at: string;
          }[],
        }),
    activeSession
      ? fetchAllPaged<{ id: string; exam_id: string }>((from, to) =>
          auth.supabase
            .from("exam_schedules")
            .select("id, exam_id")
            .eq("school_id", schoolId)
            .eq("academic_session_id", activeSession.id)
            .order("id", { ascending: true })
            .range(from, to)
        )
      : Promise.resolve({ data: [] as { id: string; exam_id: string }[], error: null }),
    activeSession
      ? fetchAllPaged<{ exam_id: string; exam_schedule_id: string }>((from, to) =>
          auth.supabase
            .from("exam_marks")
            .select("exam_id, exam_schedule_id")
            .eq("school_id", schoolId)
            .eq("academic_session_id", activeSession.id)
            .order("id", { ascending: true })
            .range(from, to)
        )
      : Promise.resolve({
          data: [] as { exam_id: string; exam_schedule_id: string }[],
          error: null,
        }),
  ]);

  if (classesRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch dashboard stats: ${classesRes.error.message}` },
      { status: 500 }
    );
  }
  if (studentsRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch students breakdown: ${studentsRes.error.message}` },
      { status: 500 }
    );
  }
  if (pendingDuesRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch pending fee dues: ${pendingDuesRes.error.message}` },
      { status: 500 }
    );
  }
  if (studentAttRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch student attendance: ${studentAttRes.error.message}` },
      { status: 500 }
    );
  }
  if (enrollRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch student enrollments: ${enrollRes.error.message}` },
      { status: 500 }
    );
  }

  // Student gender & status breakdown
  let activeStudents = 0;
  let boys = 0;
  let girls = 0;
  let otherGender = 0;
  let tcIssued = 0;
  let discontinued = 0;
  const studentFamilyMap = new Map<string, string>();
  const allStudents = studentsRes.data ?? [];

  for (const st of allStudents) {
    if (st.family_id) studentFamilyMap.set(st.id, st.family_id);
    if (st.status === "active") {
      activeStudents += 1;
      const g = (st.gender ?? "").trim().toLowerCase();
      if (g === "male") boys += 1;
      else if (g === "female") girls += 1;
      else otherGender += 1;
    } else if (st.status === "tc_issued") {
      tcIssued += 1;
    } else if (st.status === "discontinued") {
      discontinued += 1;
    }
  }
  const tcDiscontinuedCount = tcIssued + discontinued;
  const totalEnrolled = allStudents.length;

  // Family old-arrears breakdown (exact match to family-ledger-server.ts)
  let oldArrearsPending = 0;
  const defaulterEntityKeys = new Set<string>();
  if (!familiesRes.error) {
    for (const fam of familiesRes.data ?? []) {
      const arrears = Math.max(
        0,
        roundCurrency(Number(fam.old_fees_arrears) || 0)
      );
      const paid = Math.max(
        0,
        roundCurrency(Number(fam.old_arrears_paid) || 0)
      );
      const pending = Math.max(0, roundCurrency(arrears - paid));
      if (pending > 0) {
        oldArrearsPending = roundCurrency(oldArrearsPending + pending);
        defaulterEntityKeys.add(`f:${fam.id}`);
      }
    }
  }

  const activeClasses = classesRes.data ?? [];
  const enrollCountByClass = new Map<string, number>();

  let currentSessionPending = 0;
  let markedStudents = 0;
  let presentStudents = 0;
  let absentStudents = 0;
  let lateStudents = 0;
  let halfDayStudents = 0;
  let leaveStudents = 0;
  let uncoveredAbsentPeriods = 0;
  let latestExam: { id: string; name: string; status: string } | null = null;
  let totalScheduledPapers = 0;
  let completedPapers = 0;
  const markedClassIds = new Set<string>();
  const overdueStudentIds = new Set<string>();

  const absentTeacherIds = new Set<string>();
  for (const s of staffAttRes.data ?? []) {
    if (
      s.status === "absent" ||
      s.status === "on_leave" ||
      s.status === "half_day"
    ) {
      absentTeacherIds.add(s.teacher_id);
    }
  }

  if (activeSession) {
    if (activeClasses.length > 0) {
      const { countByClass } = computeActiveClassEnrollmentCounts(
        allStudents,
        enrollRes.data ?? []
      );
      for (const [cid, count] of countByClass.entries()) {
        enrollCountByClass.set(cid, count);
      }
    }

    for (const d of pendingDuesRes.data ?? []) {
      const net =
        d.net_amount !== null && d.net_amount !== undefined
          ? Number(d.net_amount)
          : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
      const bal = Math.max(0, roundCurrency(net - Number(d.paid_amount)));
      currentSessionPending = roundCurrency(currentSessionPending + bal);
      if (bal > 0) {
        const famId = studentFamilyMap.get(d.student_id);
        defaulterEntityKeys.add(famId ? `f:${famId}` : `s:${d.student_id}`);
        if (d.due_date <= todayIst) {
          overdueStudentIds.add(d.student_id);
        }
      }
    }

    for (const a of studentAttRes.data ?? []) {
      markedStudents += 1;
      markedClassIds.add(a.class_id);
      if (a.status === "present") presentStudents += 1;
      else if (a.status === "absent") absentStudents += 1;
      else if (a.status === "late") lateStudents += 1;
      else if (a.status === "half_day") halfDayStudents += 1;
      else if (a.status === "leave") leaveStudents += 1;
    }

    if (absentTeacherIds.size > 0 && checkTodayTimetable) {
      const coveredSlots = new Set(
        (subsTodayRes.data ?? []).map((s) => `${s.period_id}||${s.class_id}`)
      );
      for (const tt of ttTodayRes.data ?? []) {
        if (
          absentTeacherIds.has(tt.teacher_id) &&
          !coveredSlots.has(`${tt.period_id}||${tt.class_id}`)
        ) {
          uncoveredAbsentPeriods += 1;
        }
      }
    }

    const examRows = examsRes.data ?? [];
    if (examRows.length > 0) {
      latestExam =
        examRows.find((e) => e.status === "marks_entry") ??
        examRows.find((e) => e.status === "scheduled") ??
        examRows.find((e) => e.status === "draft") ??
        examRows[0];

      const schedIds = (examSchedRes.data ?? []).filter(
        (s) => s.exam_id === latestExam!.id
      );
      totalScheduledPapers = schedIds.length;
      const enteredSchedIds = new Set(
        (examMarksRes.data ?? [])
          .filter((m) => m.exam_id === latestExam!.id)
          .map((m) => m.exam_schedule_id)
      );
      completedPapers = enteredSchedIds.size;
    }
  }

  let todayCollection = 0;
  let todayCash = 0;
  let todayOnline = 0;
  let monthCollection = 0;
  for (const tx of monthTxRes.data ?? []) {
    const amt = Number(tx.total_amount) || 0;
    monthCollection = roundCurrency(monthCollection + amt);
    if (tx.payment_date === todayIst) {
      todayCollection = roundCurrency(todayCollection + amt);
      let cashAmt = Number(tx.cash_amount) || 0;
      let onlineAmt = Number(tx.online_amount) || 0;
      if (cashAmt === 0 && onlineAmt === 0 && amt > 0) {
        if (tx.payment_mode === "cash") cashAmt = amt;
        else onlineAmt = amt;
      }
      todayCash = roundCurrency(todayCash + cashAmt);
      todayOnline = roundCurrency(todayOnline + onlineAmt);
    }
  }

  let staffPresent = 0;
  let staffAbsent = 0;
  let staffOnLeave = 0;
  let staffMarked = 0;
  for (const s of staffAttRes.data ?? []) {
    staffMarked += 1;
    if (s.status === "present" || s.status === "late") staffPresent += 1;
    else if (s.status === "absent") staffAbsent += 1;
    else if (s.status === "on_leave") staffOnLeave += 1;
  }

  const studentAttendancePct =
    markedStudents > 0
      ? Math.round(
          ((presentStudents + lateStudents + 0.5 * halfDayStudents) /
            markedStudents) *
            100
        )
      : null;

  const classStrength: ClassStrengthItem[] = activeClasses.map((c) => ({
    id: c.id,
    name: c.name,
    section: c.section,
    wing: c.wing,
    enrolled_count: enrollCountByClass.get(c.id) ?? 0,
  }));

  const teachersCount = teachersRes.count ?? 0;
  const classesCount = activeClasses.length;
  const pendingFees = roundCurrency(oldArrearsPending + currentSessionPending);

  const payload: DashboardStatsResponse = {
    activeSessionId: activeSession?.id ?? null,
    activeSessionName: activeSession?.name ?? null,
    activeStudents,
    maxStudents: auth.school.max_students,
    teachersCount,
    classesCount,
    tcDiscontinuedCount,
    classStrength,
    readiness: {
      classesAdded: classesCount > 0,
      teachersAdded: teachersCount > 0,
      studentsAdded: activeStudents + tcDiscontinuedCount > 0,
    },
    fees: {
      todayCollection,
      todayCash,
      todayOnline,
      monthCollection,
      pendingFees,
      oldArrearsPending,
      currentSessionPending,
      defaultersCount: defaulterEntityKeys.size,
    },
    studentsBreakdown: {
      active: activeStudents,
      boys,
      girls,
      other: otherGender,
      tcIssued,
      discontinued,
      totalEnrolled,
    },
    attendance: {
      date: todayIst,
      totalStudents: activeStudents,
      markedStudents,
      presentStudents,
      absentStudents,
      lateStudents,
      halfDayStudents,
      leaveStudents,
      studentAttendancePct,
      classesMarked: markedClassIds.size,
      totalClasses: classesCount,
      totalTeachers: teachersCount,
      staffPresent,
      staffAbsent,
      staffOnLeave,
      staffMarked,
    },
    redFlags: {
      uncoveredAbsentPeriods,
      unmarkedAttendanceClasses: Math.max(0, classesCount - markedClassIds.size),
      overdueDefaultersCount: overdueStudentIds.size,
    },
    exams: {
      examId: latestExam?.id ?? null,
      examName: latestExam?.name ?? null,
      examStatus: latestExam?.status ?? null,
      totalScheduledPapers,
      completedPapers,
    },
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: PRIVATE_CACHE_HEADERS,
  });
}
