import { NextResponse } from "next/server";
import {
  requirePortalSession,
  resolveAuthorizedPortalChild,
} from "@/lib/auth/portal-session";
import {
  computeAttendancePercentage,
  getCurrentIstMonth,
  getTodayIstString,
} from "@/lib/attendance/format";
import { getMonthDateBounds } from "@/lib/attendance/validation";
import { roundCurrency } from "@/lib/fees/calc";
import { isTuitionFeeHead, pickThirdChildWaiverTarget } from "@/lib/fees/family-policy";
import { normalizeFeePolicyConfig } from "@/types/fees";
import type { PortalDiaryItem, PortalNoticeItem, PortalOverviewResponse } from "@/types/portal";

const NO_CACHE = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const auth = await requirePortalSession();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const resolved = resolveAuthorizedPortalChild(
    auth.ctx,
    searchParams.get("studentId")
  );
  if (!resolved.ok) return resolved.response;

  const { supabaseAdmin, session, school, family, activeSession, children } = auth.ctx;
  const child = resolved.child;
  const todayDate = getTodayIstString();
  const currentMonth = getCurrentIstMonth();
  const { startDate: monthStart, endDate: monthEnd } = getMonthDateBounds(currentMonth);
  const isParent = session.mode === "parent";
  const familyStudentIds = children.map((c) => c.id);

  const [
    monthAttRes,
    noticesRes,
    diaryRes,
    subjectsRes,
    teachersRes,
    famFeeRes,
    settingsRes,
    headsRes,
    duesRes,
    classesRes,
  ] = await Promise.all([
    activeSession
      ? supabaseAdmin
          .from("student_attendance")
          .select("attendance_date, status")
          .eq("school_id", school.id)
          .eq("academic_session_id", activeSession.id)
          .eq("student_id", child.id)
          .gte("attendance_date", monthStart)
          .lte("attendance_date", monthEnd)
          .returns<{ attendance_date: string; status: string }[]>()
      : Promise.resolve({ data: [] as { attendance_date: string; status: string }[] }),
    activeSession
      ? supabaseAdmin
          .from("notices")
          .select(
            "id, title, body, audience, class_id, priority, is_pinned, ref_no, expires_at, created_at"
          )
          .eq("school_id", school.id)
          .eq("academic_session_id", activeSession.id)
          .order("is_pinned", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(30)
          .returns<(PortalNoticeItem & { ref_no?: string | null; expires_at?: string | null })[]>()
      : Promise.resolve({
          data: [] as (PortalNoticeItem & { ref_no?: string | null; expires_at?: string | null })[],
        }),
    activeSession && child.class_id
      ? supabaseAdmin
          .from("daily_logbooks")
          .select(
            "id, log_date, period_no, subject_id, teacher_id, topic_taught, classwork, homework, completion_status"
          )
          .eq("school_id", school.id)
          .eq("academic_session_id", activeSession.id)
          .eq("class_id", child.class_id)
          .eq("log_date", todayDate)
          .order("period_no", { ascending: true, nullsFirst: false })
          .returns<
            {
              id: string;
              log_date: string;
              period_no: number | null;
              subject_id: string;
              teacher_id: string;
              topic_taught: string;
              classwork: string | null;
              homework: string | null;
              completion_status: string;
            }[]
          >()
      : Promise.resolve({
          data: [] as {
            id: string;
            log_date: string;
            period_no: number | null;
            subject_id: string;
            teacher_id: string;
            topic_taught: string;
            classwork: string | null;
            homework: string | null;
            completion_status: string;
          }[],
        }),
    supabaseAdmin
      .from("subjects")
      .select("id, name")
      .eq("school_id", school.id)
      .returns<{ id: string; name: string }[]>(),
    supabaseAdmin
      .from("teachers")
      .select("id, full_name")
      .eq("school_id", school.id)
      .returns<{ id: string; full_name: string }[]>(),
    isParent
      ? supabaseAdmin
          .from("families")
          .select("old_fees_arrears, old_arrears_paid, concession_amount")
          .eq("id", family.id)
          .eq("school_id", school.id)
          .maybeSingle<{
            old_fees_arrears: number;
            old_arrears_paid: number;
            concession_amount: number;
          }>()
      : Promise.resolve({ data: null }),
    isParent
      ? supabaseAdmin
          .from("school_settings")
          .select("fee_config")
          .eq("school_id", school.id)
          .maybeSingle<{ fee_config: Record<string, unknown> | null }>()
      : Promise.resolve({ data: null }),
    isParent
      ? supabaseAdmin
          .from("fee_heads")
          .select("id, name, code")
          .eq("school_id", school.id)
          .returns<{ id: string; name: string; code: string | null }[]>()
      : Promise.resolve({ data: [] as { id: string; name: string; code: string | null }[] }),
    isParent && activeSession && familyStudentIds.length > 0
      ? supabaseAdmin
          .from("student_fee_dues")
          .select("student_id, fee_head_id, base_amount, concession_amount, net_amount, paid_amount, status")
          .eq("school_id", school.id)
          .eq("academic_session_id", activeSession.id)
          .neq("status", "waived")
          .in("student_id", familyStudentIds)
          .returns<
            {
              student_id: string;
              fee_head_id: string;
              base_amount: number;
              concession_amount: number;
              net_amount: number | null;
              paid_amount: number;
              status: string;
            }[]
          >()
      : Promise.resolve({
          data: [] as {
            student_id: string;
            fee_head_id: string;
            base_amount: number;
            concession_amount: number;
            net_amount: number | null;
            paid_amount: number;
            status: string;
          }[],
        }),
    isParent
      ? supabaseAdmin
          .from("classes")
          .select("id, display_order")
          .eq("school_id", school.id)
          .returns<{ id: string; display_order: number }[]>()
      : Promise.resolve({ data: [] as { id: string; display_order: number }[] }),
  ]);

  // Attendance calculation (half_day = 0.5 consistent with ERP)
  let present = 0;
  let absent = 0;
  let half_day = 0;
  let leave = 0;
  let late = 0;
  let todayAttendanceStatus: string | null = null;
  for (const row of monthAttRes.data ?? []) {
    if (row.attendance_date === todayDate) {
      todayAttendanceStatus = row.status;
    }
    if (row.status === "present") present += 1;
    else if (row.status === "absent") absent += 1;
    else if (row.status === "half_day") half_day += 1;
    else if (row.status === "leave") leave += 1;
    else if (row.status === "late") late += 1;
  }
  const marked_days = present + absent + half_day + leave + late;

  // Notices strictly visible to parents/students (never staff/teachers-only or expired)
  const latestNotices = (noticesRes.data ?? [])
    .filter(
      (n) =>
        (!n.expires_at || n.expires_at >= todayDate) &&
        (n.audience === "all" ||
          (n.audience === "class" && child.class_id && n.class_id === child.class_id))
    )
    .slice(0, 3);

  const subjectMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s.name]));
  const teacherMap = new Map((teachersRes.data ?? []).map((t) => [t.id, t.full_name]));

  const todayLogs: PortalDiaryItem[] = (diaryRes.data ?? []).map((d) => ({
    id: d.id,
    log_date: d.log_date,
    period_no: d.period_no,
    subject_name: subjectMap.get(d.subject_id) ?? "Subject",
    teacher_name: teacherMap.get(d.teacher_id) ?? "Teacher",
    topic_taught: d.topic_taught,
    classwork: d.classwork,
    homework: d.homework,
    completion_status: d.completion_status,
  }));
  const homeworkItems = todayLogs.filter((d) => Boolean(d.homework?.trim()));

  // Compute exact family pending balance in Parent Mode (matching Family Fee Ledger)
  let pendingFeeTotal: number | null = null;
  if (isParent && famFeeRes.data) {
    const feeConfig = normalizeFeePolicyConfig(settingsRes.data?.fee_config);
    const headMap = new Map((headsRes.data ?? []).map((h) => [h.id, h]));
    const orderMap = new Map((classesRes.data ?? []).map((c) => [c.id, c.display_order]));
    const dues = duesRes.data ?? [];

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
      };
    });

    const waivedTarget = pickThirdChildWaiverTarget(kidsForPolicy, feeConfig);
    const waivedId = waivedTarget?.student_id ?? null;

    let currentDuesTotal = 0;
    let currentPaidTotal = 0;
    let autoWaiverTotal = 0;

    for (const d of dues) {
      const net =
        d.net_amount !== null && d.net_amount !== undefined
          ? Number(d.net_amount)
          : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
      const paid = Number(d.paid_amount) || 0;
      currentDuesTotal = roundCurrency(currentDuesTotal + net);
      currentPaidTotal = roundCurrency(currentPaidTotal + paid);
      const h = headMap.get(d.fee_head_id);
      if (d.student_id === waivedId && isTuitionFeeHead(h?.name, h?.code)) {
        const bal = Math.max(0, roundCurrency(net - paid));
        autoWaiverTotal = roundCurrency(autoWaiverTotal + bal);
      }
    }

    const oldArrears = Math.max(0, roundCurrency(Number(famFeeRes.data.old_fees_arrears) || 0));
    const oldPaid = Math.max(0, roundCurrency(Number(famFeeRes.data.old_arrears_paid) || 0));
    const famConcession = Math.max(
      0,
      roundCurrency(Number(famFeeRes.data.concession_amount) || 0)
    );

    const netPayable = Math.max(
      0,
      roundCurrency(oldArrears + currentDuesTotal - famConcession - autoWaiverTotal)
    );
    const totalPaid = roundCurrency(oldPaid + currentPaidTotal);
    pendingFeeTotal = Math.max(0, roundCurrency(netPayable - totalPaid));
  }

  const payload: PortalOverviewResponse = {
    school,
    session: activeSession ? { id: activeSession.id, name: activeSession.name } : null,
    family: {
      id: family.id,
      family_code: family.family_code,
      father_name: family.father_name,
      mother_name: family.mother_name,
      has_pin: family.has_pin,
      portal_last_login: family.portal_last_login,
    },
    mode: session.mode,
    children,
    selectedChild: child,
    todayDate,
    todayAttendanceStatus,
    monthAttendance: {
      month: currentMonth,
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
    },
    pendingFeeTotal,
    todayHomeworkCount: homeworkItems.length,
    todayHomeworkPreview: (homeworkItems.length > 0 ? homeworkItems : todayLogs).slice(0, 2),
    latestNotices,
  };

  return NextResponse.json(payload, { status: 200, headers: NO_CACHE });
}
