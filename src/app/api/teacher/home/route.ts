import { NextResponse } from "next/server";
import { getTodayDateString } from "@/lib/auth/routing";
import { requireTeacherApi } from "@/lib/auth/require-teacher";
import { isValidIsoDate } from "@/lib/super-admin/validation";
import type {
  TeacherAssignedClass,
  TeacherHomeResponse,
  TeacherLectureItem,
  TeacherNoticeItem,
} from "@/types/teacher-app";

function getIsoDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
}

export async function GET(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const dateParam = (searchParams.get("date") ?? "").trim();
  const date = isValidIsoDate(dateParam) ? dateParam : getTodayDateString();
  const dayOfWeek = getIsoDayOfWeek(date);
  const isSunday = dayOfWeek === 0;

  const { supabase, school, teacher, session } = auth;
  const schoolId = school.id;
  const sessionId = session.id;
  const teacherId = teacher.id;

  const [
    assignRes,
    timetableRes,
    subsRes,
    periodsRes,
    classesRes,
    subjectsRes,
    plansCountRes,
    noticesRes,
  ] = await Promise.all([
    supabase
      .from("teacher_assignments")
      .select("class_id, subject_id, is_class_teacher")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("teacher_id", teacherId)
      .returns<
        { class_id: string; subject_id: string | null; is_class_teacher: boolean }[]
      >(),
    supabase
      .from("timetable_entries")
      .select("id, day_of_week, period_id, class_id, subject_id, room_no")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("teacher_id", teacherId)
      .returns<
        {
          id: string;
          day_of_week: number;
          period_id: string;
          class_id: string;
          subject_id: string;
          room_no: string | null;
        }[]
      >(),
    supabase
      .from("substitutions")
      .select("id, period_id, class_id, subject_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("substitute_teacher_id", teacherId)
      .eq("substitution_date", date)
      .returns<
        {
          id: string;
          period_id: string;
          class_id: string;
          subject_id: string | null;
        }[]
      >(),
    supabase
      .from("school_periods")
      .select("id, period_number, name, start_time, end_time")
      .eq("school_id", schoolId)
      .returns<
        {
          id: string;
          period_number: number;
          name: string;
          start_time: string;
          end_time: string;
        }[]
      >(),
    supabase
      .from("classes")
      .select("id, name, section, display_order")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .returns<
        { id: string; name: string; section: string; display_order: number }[]
      >(),
    supabase
      .from("subjects")
      .select("id, name")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string }[]>(),
    supabase
      .from("lesson_plans")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("teacher_id", teacherId)
      .in("status", ["planned", "in_progress"]),
    supabase
      .from("notices")
      .select(
        "id, title, body, audience, class_id, priority, is_pinned, created_at"
      )
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(30)
      .returns<
        {
          id: string;
          title: string;
          body: string;
          audience: string;
          class_id: string | null;
          priority: string;
          is_pinned: boolean;
          created_at: string;
        }[]
      >(),
  ]);

  const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
  const subjectMap = new Map(
    (subjectsRes.data ?? []).map((s) => [s.id, s.name])
  );
  const periodMap = new Map((periodsRes.data ?? []).map((p) => [p.id, p]));

  const ctSet = new Set<string>();
  const assignedClassIdSet = new Set<string>();
  for (const a of assignRes.data ?? []) {
    assignedClassIdSet.add(a.class_id);
    if (a.is_class_teacher) ctSet.add(a.class_id);
  }
  for (const t of timetableRes.data ?? []) {
    assignedClassIdSet.add(t.class_id);
  }
  const assignedClassIds = Array.from(assignedClassIdSet);

  const assignedClasses: TeacherAssignedClass[] = (classesRes.data ?? [])
    .filter((c) => assignedClassIdSet.has(c.id))
    .map((c) => ({
      id: c.id,
      name: c.name,
      section: c.section,
      label: `${c.name} - ${c.section}`,
      is_class_teacher: ctSet.has(c.id),
    }));

  const myStudentsRes =
    assignedClassIds.length > 0
      ? await supabase
          .from("student_enrollments")
          .select("student_id", { count: "exact", head: true })
          .eq("school_id", schoolId)
          .eq("academic_session_id", sessionId)
          .eq("enrollment_status", "active")
          .in("class_id", assignedClassIds)
      : { count: 0 };

  const weeklyTimetable: TeacherLectureItem[] = (timetableRes.data ?? [])
    .map((t) => {
      const p = periodMap.get(t.period_id);
      const c = classMap.get(t.class_id);
      return {
        id: t.id,
        period_id: t.period_id,
        period_number: p?.period_number ?? 99,
        period_name: p?.name ?? "Period",
        start_time: p?.start_time ?? "08:00:00",
        end_time: p?.end_time ?? "08:40:00",
        day_of_week: t.day_of_week,
        class_id: t.class_id,
        class_label: c ? `${c.name} - ${c.section}` : "Class",
        subject_id: t.subject_id,
        subject_name: subjectMap.get(t.subject_id) ?? "Subject",
        room_no: t.room_no,
        isProxy: false,
      };
    })
    .sort((a, b) =>
      a.day_of_week !== b.day_of_week
        ? a.day_of_week - b.day_of_week
        : a.period_number - b.period_number
    );

  const proxyLectures: TeacherLectureItem[] = (subsRes.data ?? []).map((s) => {
    const p = periodMap.get(s.period_id);
    const c = classMap.get(s.class_id);
    return {
      id: `proxy-${s.id}`,
      period_id: s.period_id,
      period_number: p?.period_number ?? 99,
      period_name: p?.name ?? "Period",
      start_time: p?.start_time ?? "08:00:00",
      end_time: p?.end_time ?? "08:40:00",
      day_of_week: dayOfWeek,
      class_id: s.class_id,
      class_label: c ? `${c.name} - ${c.section}` : "Class",
      subject_id: s.subject_id,
      subject_name: s.subject_id
        ? subjectMap.get(s.subject_id) ?? "Proxy Class"
        : "Proxy Class",
      room_no: null,
      isProxy: true,
    };
  });

  const todayLectures = isSunday
    ? []
    : [
        ...weeklyTimetable.filter((w) => w.day_of_week === dayOfWeek),
        ...proxyLectures,
      ].sort((a, b) => a.period_number - b.period_number);

  const visibleNotices: TeacherNoticeItem[] = (noticesRes.data ?? [])
    .filter(
      (n) =>
        n.audience === "all" ||
        n.audience === "teachers" ||
        (n.audience === "class" &&
          n.class_id !== null &&
          assignedClassIdSet.has(n.class_id))
    )
    .map((n) => {
      const c = n.class_id ? classMap.get(n.class_id) : null;
      return {
        ...n,
        class_label: c ? `${c.name} - ${c.section}` : null,
      };
    });

  const response: TeacherHomeResponse = {
    date,
    dayOfWeek,
    isSunday,
    teacherProfile: {
      id: teacher.id,
      emp_code: teacher.emp_code,
      full_name: teacher.full_name,
      designation: teacher.designation,
      specialization: teacher.specialization,
      phone: teacher.phone,
      photo_url: teacher.photo_url,
      isClassTeacher: ctSet.size > 0,
      assignedClassesSummary:
        assignedClasses.length > 0
          ? assignedClasses.map((c) => c.label).slice(0, 4).join(", ") +
            (assignedClasses.length > 4
              ? ` +${assignedClasses.length - 4}`
              : "")
          : "No classes assigned yet",
    },
    assignedClasses,
    snapshot: {
      assignedClassesCount: assignedClasses.length,
      myStudentsCount: myStudentsRes.count ?? 0,
      todayLecturesCount: todayLectures.length,
      weeklyPeriodsCount: weeklyTimetable.length,
      activePlansCount: plansCountRes.count ?? 0,
      noticesCount: visibleNotices.length,
    },
    todayLectures,
    weeklyTimetable,
    recentNotices: visibleNotices.slice(0, 5),
  };

  return NextResponse.json(response, {
    status: 200,
    headers: {
      "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
    },
  });
}
