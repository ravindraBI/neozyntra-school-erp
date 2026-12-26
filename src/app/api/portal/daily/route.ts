import { NextResponse } from "next/server";
import {
  requirePortalSession,
  resolveAuthorizedPortalChild,
} from "@/lib/auth/portal-session";
import { getTodayIstString } from "@/lib/attendance/format";
import type {
  PortalCalendarHoliday,
  PortalDailyResponse,
  PortalDiaryItem,
  PortalNoticeItem,
  PortalTimetablePeriod,
  PortalTimetableSlot,
} from "@/types/portal";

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

  const { supabaseAdmin, school, activeSession } = auth.ctx;
  const child = resolved.child;
  const todayDate = getTodayIstString();

  if (!activeSession) {
    const empty: PortalDailyResponse = {
      studentId: child.id,
      classLabel: child.class_label,
      todayDate,
      periods: [],
      timetable: [],
      diary: [],
      notices: [],
      holidays: [],
    };
    return NextResponse.json(empty, { status: 200, headers: NO_CACHE });
  }

  const [
    classRowRes,
    periodsRes,
    timetableRes,
    diaryRes,
    noticesRes,
    calendarRes,
    subjectsRes,
    teachersRes,
  ] = await Promise.all([
    child.class_id
      ? supabaseAdmin
          .from("classes")
          .select("wing")
          .eq("id", child.class_id)
          .eq("school_id", school.id)
          .maybeSingle<{ wing: string | null }>()
      : Promise.resolve({ data: null }),
    supabaseAdmin
      .from("school_periods")
      .select("id, wing, period_number, name, start_time, end_time, is_break, is_active")
      .eq("school_id", school.id)
      .eq("is_active", true)
      .order("period_number", { ascending: true })
      .order("start_time", { ascending: true })
      .returns<
        {
          id: string;
          wing: string | null;
          period_number: number;
          name: string;
          start_time: string;
          end_time: string;
          is_break: boolean;
          is_active: boolean;
        }[]
      >(),
    child.class_id
      ? supabaseAdmin
          .from("timetable_entries")
          .select("id, day_of_week, period_id, subject_id, teacher_id, room_no")
          .eq("school_id", school.id)
          .eq("academic_session_id", activeSession.id)
          .eq("class_id", child.class_id)
          .returns<
            {
              id: string;
              day_of_week: number;
              period_id: string;
              subject_id: string;
              teacher_id: string;
              room_no: string | null;
            }[]
          >()
      : Promise.resolve({
          data: [] as {
            id: string;
            day_of_week: number;
            period_id: string;
            subject_id: string;
            teacher_id: string;
            room_no: string | null;
          }[],
        }),
    child.class_id
      ? supabaseAdmin
          .from("daily_logbooks")
          .select(
            "id, log_date, period_no, subject_id, teacher_id, topic_taught, classwork, homework, completion_status"
          )
          .eq("school_id", school.id)
          .eq("academic_session_id", activeSession.id)
          .eq("class_id", child.class_id)
          .order("log_date", { ascending: false })
          .order("period_no", { ascending: true, nullsFirst: false })
          .limit(40)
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
      .from("notices")
      .select(
        "id, title, body, audience, class_id, priority, is_pinned, ref_no, expires_at, created_at"
      )
      .eq("school_id", school.id)
      .eq("academic_session_id", activeSession.id)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(40)
      .returns<(PortalNoticeItem & { ref_no?: string | null; expires_at?: string | null })[]>(),
    supabaseAdmin
      .from("school_calendar")
      .select("id, title, event_type, start_date, end_date, audience, description")
      .eq("school_id", school.id)
      .eq("academic_session_id", activeSession.id)
      .gte("end_date", todayDate)
      .order("start_date", { ascending: true })
      .limit(50)
      .returns<
        {
          id: string;
          title: string;
          event_type: string;
          start_date: string;
          end_date: string;
          audience: string;
          description: string | null;
        }[]
      >(),
    supabaseAdmin
      .from("subjects")
      .select("id, name, code")
      .eq("school_id", school.id)
      .returns<{ id: string; name: string; code: string | null }[]>(),
    supabaseAdmin
      .from("teachers")
      .select("id, full_name")
      .eq("school_id", school.id)
      .returns<{ id: string; full_name: string }[]>(),
  ]);

  const subjectMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s]));
  const teacherMap = new Map((teachersRes.data ?? []).map((t) => [t.id, t.full_name]));

  const allPeriods = periodsRes.data ?? [];
  const usedPeriodIds = new Set((timetableRes.data ?? []).map((t) => t.period_id));
  const classWing = (classRowRes.data?.wing ?? "").trim().toLowerCase();

  // Filter periods to the class's wing if matching periods exist (or used in timetable), else fallback to all
  const wingMatched = allPeriods.filter(
    (p) =>
      usedPeriodIds.has(p.id) ||
      (classWing && (p.wing ?? "").trim().toLowerCase() === classWing)
  );
  const chosenPeriods = wingMatched.length > 0 ? wingMatched : allPeriods;

  // Deduplicate by period_number if both general & wing periods overlap without being used
  const periods: PortalTimetablePeriod[] = chosenPeriods.map((p) => ({
    id: p.id,
    period_number: p.period_number,
    name: p.name,
    start_time: p.start_time,
    end_time: p.end_time,
    is_break: p.is_break,
  }));

  const timetable: PortalTimetableSlot[] = (timetableRes.data ?? []).map((t) => {
    const subj = subjectMap.get(t.subject_id);
    return {
      id: t.id,
      day_of_week: t.day_of_week,
      period_id: t.period_id,
      subject_name: subj?.name ?? "Subject",
      subject_code: subj?.code ?? null,
      teacher_name: teacherMap.get(t.teacher_id) ?? "Teacher",
      room_no: t.room_no,
    };
  });

  const diary: PortalDiaryItem[] = (diaryRes.data ?? []).map((d) => ({
    id: d.id,
    log_date: d.log_date,
    period_no: d.period_no,
    subject_name: subjectMap.get(d.subject_id)?.name ?? "Subject",
    teacher_name: teacherMap.get(d.teacher_id) ?? "Teacher",
    topic_taught: d.topic_taught,
    classwork: d.classwork,
    homework: d.homework,
    completion_status: d.completion_status,
  }));

  // Strictly exclude staff/teachers notices and past-expiry notices in /portal
  const notices = (noticesRes.data ?? []).filter(
    (n) =>
      (!n.expires_at || n.expires_at >= todayDate) &&
      (n.audience === "all" ||
        (n.audience === "class" && child.class_id && n.class_id === child.class_id))
  );

  const holidays: PortalCalendarHoliday[] = (calendarRes.data ?? [])
    .filter((c) => c.audience !== "teachers" && c.audience !== "staff")
    .map((c) => ({
      id: c.id,
      title: c.title,
      event_type: c.event_type,
      start_date: c.start_date,
      end_date: c.end_date,
      description: c.description,
    }));

  const payload: PortalDailyResponse = {
    studentId: child.id,
    classLabel: child.class_label,
    todayDate,
    periods,
    timetable,
    diary,
    notices,
    holidays,
  };

  return NextResponse.json(payload, { status: 200, headers: NO_CACHE });
}
