import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  formatTimeHHMM,
  getCurrentIstTimeHHMM,
  getDayOfWeekFromIsoDate,
} from "@/lib/timetable/helpers";
import type {
  AbsentTeacherInfo,
  LiveGridClassCard,
  LiveGridResponse,
  SchoolPeriodRecord,
} from "@/types/timetable";

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = auth.school.id;
  const todayIst = getTodayDateString();
  const currentIstTime = getCurrentIstTimeHHMM();

  const dateParam = (searchParams.get("date") ?? "").trim();
  const date = dateParam || todayIst;
  if (!isValidIsoDate(date)) {
    return NextResponse.json(
      { error: "date must be a valid YYYY-MM-DD date." },
      { status: 400 }
    );
  }

  const dayOverrideParam = searchParams.get("dayOfWeek");
  const parsedDayOverride = dayOverrideParam ? Number(dayOverrideParam) : null;
  const hasDayOverride =
    parsedDayOverride !== null &&
    Number.isInteger(parsedDayOverride) &&
    parsedDayOverride >= 1 &&
    parsedDayOverride <= 6;

  const calendarDay = getDayOfWeekFromIsoDate(date);
  const dayOfWeek = hasDayOverride ? parsedDayOverride! : calendarDay;
  const isSunday = !hasDayOverride && calendarDay === 0;
  const requestedPeriodId = (searchParams.get("periodId") ?? "").trim();

  const [sessionRes, classesRes, periodsRes, teachersRes, subjectsRes, attRes] =
    await Promise.all([
      resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
      auth.supabase
        .from("classes")
        .select("id, name, section, room_no")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("display_order", { ascending: true })
        .order("name", { ascending: true })
        .order("section", { ascending: true })
        .returns<
          { id: string; name: string; section: string; room_no: string | null }[]
        >(),
      auth.supabase
        .from("school_periods")
        .select(
          "id, school_id, wing, period_number, name, start_time, end_time, is_break, is_active, created_at"
        )
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("period_number", { ascending: true })
        .order("start_time", { ascending: true })
        .returns<SchoolPeriodRecord[]>(),
      auth.supabase
        .from("teachers")
        .select("id, full_name, emp_code, phone, specialization")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("full_name", { ascending: true })
        .returns<
          {
            id: string;
            full_name: string;
            emp_code: string | null;
            phone: string | null;
            specialization: string | null;
          }[]
        >(),
      auth.supabase
        .from("subjects")
        .select("id, name")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string }[]>(),
      auth.supabase
        .from("staff_attendance")
        .select("teacher_id, status, remarks")
        .eq("school_id", schoolId)
        .eq("attendance_date", date)
        .in("status", ["absent", "on_leave", "half_day"])
        .returns<{ teacher_id: string; status: string; remarks: string | null }[]>(),
    ]);

  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }

  const classes = classesRes.data ?? [];
  const allPeriods = periodsRes.data ?? [];
  const teachingPeriods = allPeriods.filter((p) => !p.is_break);
  const teachers = teachersRes.data ?? [];
  const subjects = subjectsRes.data ?? [];
  const activeSession = sessionRes.session;

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  const absentSet = new Set<string>();
  const absentTeachersToday: AbsentTeacherInfo[] = [];
  for (const a of attRes.data ?? []) {
    const t = teacherMap.get(a.teacher_id);
    if (!t) continue;
    absentSet.add(a.teacher_id);
    absentTeachersToday.push({
      teacher_id: t.id,
      full_name: t.full_name,
      emp_code: t.emp_code,
      phone: t.phone,
      status: a.status,
      remarks: a.remarks,
    });
  }

  // Pick selected period: explicit query param > currently running IST period > first teaching period.
  const livePeriodNow =
    !isSunday && date === todayIst && !hasDayOverride
      ? teachingPeriods.find((p) => {
          const s = formatTimeHHMM(p.start_time);
          const e = formatTimeHHMM(p.end_time);
          return currentIstTime >= s && currentIstTime < e;
        }) ?? null
      : null;

  const explicitPeriod =
    requestedPeriodId && isValidUuid(requestedPeriodId)
      ? teachingPeriods.find((p) => p.id === requestedPeriodId) ?? null
      : null;

  const selectedPeriod =
    explicitPeriod ?? livePeriodNow ?? teachingPeriods[0] ?? null;

  const isLiveNow = Boolean(
    selectedPeriod &&
      livePeriodNow &&
      selectedPeriod.id === livePeriodNow.id &&
      !isSunday &&
      !hasDayOverride &&
      date === todayIst
  );
  const isPreviewMode = !isLiveNow;

  if (!selectedPeriod || !activeSession || isSunday) {
    const response: LiveGridResponse = {
      date,
      dayOfWeek,
      isSunday,
      isLiveNow: false,
      isPreviewMode: true,
      currentIstTime,
      selectedPeriod,
      periods: teachingPeriods,
      activeSessionId: activeSession?.id ?? null,
      activeSessionName: activeSession?.name ?? null,
      grid: classes.map((c) => ({
        class_id: c.id,
        class_name: c.name,
        section: c.section,
        room_no: c.room_no,
        subject_name: null,
        teacher_name: null,
        teacher_id: null,
        status: "free_period",
        original_teacher_name: null,
        substitute_teacher_name: null,
      })),
      freeTeachersNow: [],
      absentTeachersToday,
      stats: {
        runningCount: 0,
        substitutedCount: 0,
        teacherAbsentCount: 0,
        freePeriodCount: classes.length,
      },
    };
    return NextResponse.json(response, {
    status: 200,
    headers: {
      "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
    },
  });
  }

  const [ttRes, subsRes] = await Promise.all([
    auth.supabase
      .from("timetable_entries")
      .select("class_id, subject_id, teacher_id, room_no")
      .eq("school_id", schoolId)
      .eq("academic_session_id", activeSession.id)
      .eq("day_of_week", dayOfWeek)
      .eq("period_id", selectedPeriod.id)
      .returns<
        {
          class_id: string;
          subject_id: string;
          teacher_id: string;
          room_no: string | null;
        }[]
      >(),
    // When previewing a different dayOfWeek, only show substitutions for today if date matches.
    hasDayOverride
      ? Promise.resolve({
          data: [] as {
            class_id: string;
            original_teacher_id: string | null;
            substitute_teacher_id: string;
            subject_id: string | null;
          }[],
        })
      : auth.supabase
          .from("substitutions")
          .select("class_id, original_teacher_id, substitute_teacher_id, subject_id")
          .eq("school_id", schoolId)
          .eq("academic_session_id", activeSession.id)
          .eq("substitution_date", date)
          .eq("period_id", selectedPeriod.id)
          .returns<
            {
              class_id: string;
              original_teacher_id: string | null;
              substitute_teacher_id: string;
              subject_id: string | null;
            }[]
          >(),
  ]);

  const ttByClass = new Map((ttRes.data ?? []).map((e) => [e.class_id, e]));
  const subByClass = new Map((subsRes.data ?? []).map((s) => [s.class_id, s]));

  const busyTeachers = new Set<string>();
  for (const e of ttRes.data ?? []) {
    busyTeachers.add(e.teacher_id);
  }
  for (const s of subsRes.data ?? []) {
    busyTeachers.add(s.substitute_teacher_id);
  }

  let runningCount = 0;
  let substitutedCount = 0;
  let teacherAbsentCount = 0;
  let freePeriodCount = 0;

  const grid: LiveGridClassCard[] = classes.map((cls) => {
    const tt = ttByClass.get(cls.id);
    const sub = subByClass.get(cls.id);

    if (sub) {
      substitutedCount += 1;
      const subT = teacherMap.get(sub.substitute_teacher_id);
      const origId = sub.original_teacher_id ?? tt?.teacher_id ?? null;
      const origT = origId ? teacherMap.get(origId) : undefined;
      const subjId = sub.subject_id ?? tt?.subject_id ?? null;
      const subj = subjId ? subjectMap.get(subjId) : undefined;
      return {
        class_id: cls.id,
        class_name: cls.name,
        section: cls.section,
        room_no: tt?.room_no || cls.room_no || null,
        subject_name: subj?.name ?? null,
        teacher_name: subT?.full_name ?? "Substitute",
        teacher_id: sub.substitute_teacher_id,
        status: "substituted",
        original_teacher_name: origT?.full_name ?? null,
        substitute_teacher_name: subT?.full_name ?? null,
      };
    }

    if (tt) {
      const origT = teacherMap.get(tt.teacher_id);
      const subj = subjectMap.get(tt.subject_id);
      const isTeacherAbsent = !hasDayOverride && absentSet.has(tt.teacher_id);

      if (isTeacherAbsent) {
        teacherAbsentCount += 1;
        return {
          class_id: cls.id,
          class_name: cls.name,
          section: cls.section,
          room_no: tt.room_no || cls.room_no || null,
          subject_name: subj?.name ?? null,
          teacher_name: origT?.full_name ?? "Unknown",
          teacher_id: tt.teacher_id,
          status: "teacher_absent",
          original_teacher_name: origT?.full_name ?? null,
          substitute_teacher_name: null,
        };
      }

      runningCount += 1;
      return {
        class_id: cls.id,
        class_name: cls.name,
        section: cls.section,
        room_no: tt.room_no || cls.room_no || null,
        subject_name: subj?.name ?? null,
        teacher_name: origT?.full_name ?? "Unknown",
        teacher_id: tt.teacher_id,
        status: "running",
        original_teacher_name: null,
        substitute_teacher_name: null,
      };
    }

    freePeriodCount += 1;
    return {
      class_id: cls.id,
      class_name: cls.name,
      section: cls.section,
      room_no: cls.room_no,
      subject_name: null,
      teacher_name: null,
      teacher_id: null,
      status: "free_period",
      original_teacher_name: null,
      substitute_teacher_name: null,
    };
  });

  const freeTeachersNow = teachers
    .filter((t) => {
      if (!hasDayOverride && absentSet.has(t.id)) return false;
      if (busyTeachers.has(t.id)) return false;
      return true;
    })
    .map((t) => ({
      teacher_id: t.id,
      full_name: t.full_name,
      specialization: t.specialization,
    }));

  const response: LiveGridResponse = {
    date,
    dayOfWeek,
    isSunday: false,
    isLiveNow,
    isPreviewMode,
    currentIstTime,
    selectedPeriod,
    periods: teachingPeriods,
    activeSessionId: activeSession.id,
    activeSessionName: activeSession.name,
    grid,
    freeTeachersNow,
    absentTeachersToday: hasDayOverride ? [] : absentTeachersToday,
    stats: {
      runningCount,
      substitutedCount,
      teacherAbsentCount,
      freePeriodCount,
    },
  };

  return NextResponse.json(response, {
    status: 200,
    headers: {
      "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
    },
  });
}
