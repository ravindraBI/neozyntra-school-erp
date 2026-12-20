import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate } from "@/lib/super-admin/validation";
import { getDayOfWeekFromIsoDate } from "@/lib/timetable/helpers";
import type {
  AbsentTeacherInfo,
  FreeTeacherOption,
  PlannerSlotItem,
  SchoolPeriodRecord,
  SubstitutionItem,
  SubstitutionPlannerResponse,
} from "@/types/timetable";

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const dateParam = (searchParams.get("date") ?? "").trim();
  const date = dateParam || getTodayDateString();
  const schoolId = auth.school.id;

  if (!isValidIsoDate(date)) {
    return NextResponse.json(
      { error: "date must be a valid YYYY-MM-DD date." },
      { status: 400 }
    );
  }

  const dayOfWeek = getDayOfWeekFromIsoDate(date);

  const [sessionRes, teachersRes, periodsRes, classesRes, subjectsRes, attRes] =
    await Promise.all([
      resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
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
        .from("school_periods")
        .select(
          "id, school_id, wing, period_number, name, start_time, end_time, is_break, is_active, created_at"
        )
        .eq("school_id", schoolId)
        .eq("is_break", false)
        .eq("is_active", true)
        .order("period_number", { ascending: true })
        .order("start_time", { ascending: true })
        .returns<SchoolPeriodRecord[]>(),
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
        .from("subjects")
        .select("id, name")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("name", { ascending: true })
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

  const teachers = teachersRes.data ?? [];
  const periods = periodsRes.data ?? [];
  const classes = classesRes.data ?? [];
  const subjects = subjectsRes.data ?? [];
  const activeSession = sessionRes.session;

  if (dayOfWeek === 0 || !activeSession) {
    const empty: SubstitutionPlannerResponse = {
      date,
      dayOfWeek,
      isSunday: dayOfWeek === 0,
      activeSessionId: activeSession?.id ?? null,
      activeSessionName: activeSession?.name ?? null,
      absentTeachers: [],
      slots: [],
      allSubstitutions: [],
      classes,
      periods,
      subjects,
      teachers: teachers.map((t) => ({
        id: t.id,
        full_name: t.full_name,
        phone: t.phone,
        specialization: t.specialization,
      })),
      summary: {
        absentTeacherCount: 0,
        totalAffectedPeriods: 0,
        coveredCount: 0,
        uncoveredCount: 0,
      },
    };
    return NextResponse.json(empty, { status: 200 });
  }

  const sessionId = activeSession.id;

  const [ttRes, subsRes] = await Promise.all([
    auth.supabase
      .from("timetable_entries")
      .select("id, period_id, class_id, subject_id, teacher_id, room_no")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("day_of_week", dayOfWeek)
      .returns<
        {
          id: string;
          period_id: string;
          class_id: string;
          subject_id: string;
          teacher_id: string;
          room_no: string | null;
        }[]
      >(),
    auth.supabase
      .from("substitutions")
      .select(
        "id, substitution_date, period_id, class_id, timetable_entry_id, original_teacher_id, substitute_teacher_id, subject_id, reason"
      )
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("substitution_date", date)
      .returns<
        {
          id: string;
          substitution_date: string;
          period_id: string;
          class_id: string;
          timetable_entry_id: string | null;
          original_teacher_id: string | null;
          substitute_teacher_id: string;
          subject_id: string | null;
          reason: string | null;
        }[]
      >(),
  ]);

  if (ttRes.error) {
    return NextResponse.json(
      { error: `Failed to load timetable: ${ttRes.error.message}` },
      { status: 500 }
    );
  }
  if (subsRes.error) {
    return NextResponse.json(
      { error: `Failed to load substitutions: ${subsRes.error.message}` },
      { status: 500 }
    );
  }

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const periodMap = new Map(periods.map((p) => [p.id, p]));
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  const absentStatusMap = new Map<string, { status: string; remarks: string | null }>();
  const absentTeachers: AbsentTeacherInfo[] = [];
  for (const row of attRes.data ?? []) {
    const t = teacherMap.get(row.teacher_id);
    if (!t) continue;
    absentStatusMap.set(row.teacher_id, {
      status: row.status,
      remarks: row.remarks,
    });
    absentTeachers.push({
      teacher_id: t.id,
      full_name: t.full_name,
      emp_code: t.emp_code,
      phone: t.phone,
      status: row.status,
      remarks: row.remarks,
    });
  }
  absentTeachers.sort((a, b) => a.full_name.localeCompare(b.full_name));

  // Track teacher occupancy and daily load (regular + proxy)
  const regularLoad = new Map<string, number>();
  const proxyLoad = new Map<string, number>();
  const busyByPeriod = new Map<string, Set<string>>();

  for (const entry of ttRes.data ?? []) {
    if (!periodMap.has(entry.period_id)) continue;
    regularLoad.set(entry.teacher_id, (regularLoad.get(entry.teacher_id) ?? 0) + 1);
    const set = busyByPeriod.get(entry.period_id) ?? new Set<string>();
    set.add(entry.teacher_id);
    busyByPeriod.set(entry.period_id, set);
  }

  const subBySlot = new Map<string, SubstitutionItem>();
  const allSubstitutions: SubstitutionItem[] = [];

  for (const s of subsRes.data ?? []) {
    const p = periodMap.get(s.period_id);
    const c = classMap.get(s.class_id);
    const orig = s.original_teacher_id
      ? teacherMap.get(s.original_teacher_id)
      : undefined;
    const subT = teacherMap.get(s.substitute_teacher_id);
    const subj = s.subject_id ? subjectMap.get(s.subject_id) : undefined;

    proxyLoad.set(
      s.substitute_teacher_id,
      (proxyLoad.get(s.substitute_teacher_id) ?? 0) + 1
    );
    const busySet = busyByPeriod.get(s.period_id) ?? new Set<string>();
    busySet.add(s.substitute_teacher_id);
    busyByPeriod.set(s.period_id, busySet);

    const item: SubstitutionItem = {
      id: s.id,
      substitution_date: s.substitution_date,
      period_id: s.period_id,
      period_name: p?.name ?? "Period",
      period_number: p?.period_number ?? 99,
      start_time: p?.start_time ?? "00:00:00",
      end_time: p?.end_time ?? "00:00:00",
      class_id: s.class_id,
      class_label: c ? `${c.name} - ${c.section}` : "Unknown",
      room_no: c?.room_no ?? null,
      timetable_entry_id: s.timetable_entry_id,
      original_teacher_id: s.original_teacher_id,
      original_teacher_name: orig?.full_name ?? null,
      substitute_teacher_id: s.substitute_teacher_id,
      substitute_teacher_name: subT?.full_name ?? "Unknown",
      substitute_teacher_phone: subT?.phone ?? null,
      subject_id: s.subject_id,
      subject_name: subj?.name ?? null,
      reason: s.reason,
    };

    allSubstitutions.push(item);
    subBySlot.set(`${s.period_id}||${s.class_id}`, item);
  }

  allSubstitutions.sort((a, b) => {
    if (a.period_number !== b.period_number) {
      return a.period_number - b.period_number;
    }
    return a.class_label.localeCompare(b.class_label);
  });

  // Build freeTeachers list per period (sorted by lowest daily load first)
  const freeTeachersByPeriod = new Map<string, FreeTeacherOption[]>();
  for (const p of periods) {
    const busy = busyByPeriod.get(p.id) ?? new Set<string>();
    const options: FreeTeacherOption[] = [];
    for (const t of teachers) {
      if (absentStatusMap.has(t.id)) continue;
      if (busy.has(t.id)) continue;
      const reg = regularLoad.get(t.id) ?? 0;
      const prx = proxyLoad.get(t.id) ?? 0;
      options.push({
        teacher_id: t.id,
        full_name: t.full_name,
        specialization: t.specialization,
        phone: t.phone,
        regular_load: reg,
        proxy_load: prx,
        daily_load: reg + prx,
      });
    }
    options.sort((a, b) => {
      if (a.daily_load !== b.daily_load) return a.daily_load - b.daily_load;
      return a.full_name.localeCompare(b.full_name);
    });
    freeTeachersByPeriod.set(p.id, options);
  }

  // Build affected slots for all absent/on_leave/half_day teachers
  const slots: PlannerSlotItem[] = [];
  for (const entry of ttRes.data ?? []) {
    const absInfo = absentStatusMap.get(entry.teacher_id);
    if (!absInfo) continue;
    const p = periodMap.get(entry.period_id);
    const c = classMap.get(entry.class_id);
    if (!p || !c) continue;

    const orig = teacherMap.get(entry.teacher_id);
    const subj = subjectMap.get(entry.subject_id);
    const existingSub = subBySlot.get(`${entry.period_id}||${entry.class_id}`) ?? null;

    slots.push({
      key: `${entry.period_id}||${entry.class_id}`,
      timetable_entry_id: entry.id,
      period_id: p.id,
      period_name: p.name,
      period_number: p.period_number,
      start_time: p.start_time,
      end_time: p.end_time,
      class_id: c.id,
      class_label: `${c.name} - ${c.section}`,
      room_no: entry.room_no || c.room_no || null,
      subject_id: entry.subject_id,
      subject_name: subj?.name ?? "Unknown",
      original_teacher_id: entry.teacher_id,
      original_teacher_name: orig?.full_name ?? "Unknown",
      original_teacher_status: absInfo.status,
      substitution: existingSub,
      freeTeachers: freeTeachersByPeriod.get(p.id) ?? [],
    });
  }

  slots.sort((a, b) => {
    if (a.period_number !== b.period_number) return a.period_number - b.period_number;
    return a.class_label.localeCompare(b.class_label);
  });

  const coveredCount = slots.filter((s) => s.substitution !== null).length;

  const response: SubstitutionPlannerResponse = {
    date,
    dayOfWeek,
    isSunday: false,
    activeSessionId: sessionId,
    activeSessionName: activeSession.name,
    absentTeachers,
    slots,
    allSubstitutions,
    classes,
    periods,
    subjects,
    teachers: teachers.map((t) => ({
      id: t.id,
      full_name: t.full_name,
      phone: t.phone,
      specialization: t.specialization,
    })),
    summary: {
      absentTeacherCount: absentTeachers.length,
      totalAffectedPeriods: slots.length,
      coveredCount,
      uncoveredCount: slots.length - coveredCount,
    },
  };

  return NextResponse.json(response, { status: 200 });
}
