import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  LOGBOOK_COMPLETION_STATUSES,
  type LogbookCompletionStatus,
  type LogbookEntryItem,
  type TeacherLogCompliance,
} from "@/types/sprint4c";

interface LogRow {
  id: string;
  teacher_id: string;
  class_id: string;
  subject_id: string;
  log_date: string;
  period_no: number | null;
  topic_taught: string;
  classwork: string | null;
  homework: string | null;
  completion_status: string;
  created_at: string;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const dateParam = (searchParams.get("date") ?? "").trim();
  const logDate = isValidIsoDate(dateParam) ? dateParam : getTodayDateString();
  const classId = (searchParams.get("classId") ?? "").trim();
  const teacherId = (searchParams.get("teacherId") ?? "").trim();
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  const sessionId = sessionRes.session?.id ?? null;

  let logsQuery = auth.supabase
    .from("daily_logbooks")
    .select(
      "id, teacher_id, class_id, subject_id, log_date, period_no, topic_taught, classwork, homework, completion_status, created_at"
    )
    .eq("school_id", schoolId)
    .eq("log_date", logDate)
    .order("period_no", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false });

  if (sessionId) logsQuery = logsQuery.eq("academic_session_id", sessionId);

  const [logsRes, teachersRes, classesRes, subjectsRes] = await Promise.all([
    logsQuery.returns<LogRow[]>(),
    auth.supabase
      .from("teachers")
      .select("id, full_name, emp_code")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("full_name", { ascending: true })
      .returns<{ id: string; full_name: string; emp_code: string | null }[]>(),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>(),
    auth.supabase
      .from("subjects")
      .select("id, name")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("name", { ascending: true })
      .returns<{ id: string; name: string }[]>(),
  ]);

  if (logsRes.error) {
    return NextResponse.json(
      { error: `Failed to load logbook: ${logsRes.error.message}` },
      { status: 500 }
    );
  }

  const allLogsForDate = logsRes.data ?? [];
  const countByTeacher = new Map<string, number>();
  for (const row of allLogsForDate) {
    countByTeacher.set(
      row.teacher_id,
      (countByTeacher.get(row.teacher_id) ?? 0) + 1
    );
  }

  const teacherLogStatus: TeacherLogCompliance[] = (teachersRes.data ?? []).map(
    (t) => {
      const cnt = countByTeacher.get(t.id) ?? 0;
      return {
        teacher_id: t.id,
        full_name: t.full_name,
        emp_code: t.emp_code,
        logged_count: cnt,
        has_logged: cnt > 0,
      };
    }
  );

  const teacherMap = new Map(
    (teachersRes.data ?? []).map((t) => [t.id, t.full_name])
  );
  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );
  const subjectMap = new Map(
    (subjectsRes.data ?? []).map((s) => [s.id, s.name])
  );

  let entries: LogbookEntryItem[] = allLogsForDate.map((l) => ({
    ...l,
    teacher_name: teacherMap.get(l.teacher_id) ?? "Teacher",
    class_label: classMap.get(l.class_id) ?? "Class",
    subject_name: subjectMap.get(l.subject_id) ?? "Subject",
  }));

  if (isValidUuid(classId)) {
    entries = entries.filter((e) => e.class_id === classId);
  }
  if (isValidUuid(teacherId)) {
    entries = entries.filter((e) => e.teacher_id === teacherId);
  }

  return NextResponse.json(
    {
      date: logDate,
      entries,
      teacherLogStatus,
      teachers: teachersRes.data ?? [],
      classes: classesRes.data ?? [],
      subjects: subjectsRes.data ?? [],
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin", "supervisor", "teacher"]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const teacherId = String(body.teacher_id ?? "").trim();
  const classId = String(body.class_id ?? "").trim();
  const subjectId = String(body.subject_id ?? "").trim();
  const logDate = String(body.log_date ?? "").trim() || getTodayDateString();
  const rawPeriod = body.period_no;
  const periodNo =
    rawPeriod === "" || rawPeriod === null || rawPeriod === undefined
      ? null
      : Math.max(1, Math.min(12, Math.floor(Number(rawPeriod))));
  const topicTaught = String(body.topic_taught ?? "").trim().slice(0, 300);
  const classwork = String(body.classwork ?? "").trim().slice(0, 800) || null;
  const homework = String(body.homework ?? "").trim().slice(0, 800) || null;
  const completionStatus = String(body.completion_status ?? "completed")
    .trim()
    .toLowerCase();

  if (!isValidUuid(teacherId) || !isValidUuid(classId) || !isValidUuid(subjectId)) {
    return NextResponse.json(
      { error: "Teacher, Class, and Subject are required." },
      { status: 400 }
    );
  }
  if (!isValidIsoDate(logDate)) {
    return NextResponse.json({ error: "Valid log date is required." }, { status: 400 });
  }
  if (topicTaught.length < 2) {
    return NextResponse.json(
      { error: "Topic taught is required (min 2 chars)." },
      { status: 400 }
    );
  }
  if (
    !LOGBOOK_COMPLETION_STATUSES.includes(
      completionStatus as LogbookCompletionStatus
    )
  ) {
    return NextResponse.json(
      { error: "Invalid completion status." },
      { status: 400 }
    );
  }
  if (periodNo !== null && Number.isNaN(periodNo)) {
    return NextResponse.json(
      { error: "Period number must be between 1 and 12." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const [sessionRes, teacherRes, classRes, subjectRes] = await Promise.all([
    resolveSchoolSession(
      auth.supabase,
      schoolId,
      typeof body.academic_session_id === "string"
        ? body.academic_session_id
        : null
    ),
    auth.supabase
      .from("teachers")
      .select("id")
      .eq("id", teacherId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    auth.supabase
      .from("classes")
      .select("id")
      .eq("id", classId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    auth.supabase
      .from("subjects")
      .select("id")
      .eq("id", subjectId)
      .eq("school_id", schoolId)
      .maybeSingle(),
  ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  if (!teacherRes.data || !classRes.data || !subjectRes.data) {
    return NextResponse.json(
      { error: "Selected teacher, class, or subject not found in your school." },
      { status: 404 }
    );
  }

  const { data: inserted, error } = await auth.supabase
    .from("daily_logbooks")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionRes.session.id,
      teacher_id: teacherId,
      class_id: classId,
      subject_id: subjectId,
      log_date: logDate,
      period_no: periodNo,
      topic_taught: topicTaught,
      classwork,
      homework,
      completion_status: completionStatus,
    })
    .select(
      "id, teacher_id, class_id, subject_id, log_date, period_no, topic_taught, classwork, homework, completion_status, created_at"
    )
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to save log entry: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ entry: inserted }, { status: 201 });
}
