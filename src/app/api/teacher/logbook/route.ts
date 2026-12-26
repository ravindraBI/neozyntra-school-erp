import { NextResponse } from "next/server";
import { getTodayDateString } from "@/lib/auth/routing";
import {
  getTeacherAssignedClassIds,
  requireTeacherApi,
} from "@/lib/auth/require-teacher";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  LOGBOOK_COMPLETION_STATUSES,
  type LogbookCompletionStatus,
} from "@/types/sprint4c";

export async function GET(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const dateParam = (searchParams.get("date") ?? "").trim();
  const logDate = isValidIsoDate(dateParam) ? dateParam : getTodayDateString();
  const { supabase, school, teacher, session } = auth;

  const [entriesRes, classesRes, subjectsRes, assigned, ttSubjectsRes, assignSubjectsRes] = await Promise.all([
    supabase
      .from("daily_logbooks")
      .select(
        "id, class_id, subject_id, log_date, period_no, topic_taught, classwork, homework, completion_status, created_at"
      )
      .eq("school_id", school.id)
      .eq("academic_session_id", session.id)
      .eq("teacher_id", teacher.id)
      .eq("log_date", logDate)
      .order("period_no", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false })
      .returns<
        {
          id: string;
          class_id: string;
          subject_id: string;
          log_date: string;
          period_no: number | null;
          topic_taught: string;
          classwork: string | null;
          homework: string | null;
          completion_status: string;
          created_at: string;
        }[]
      >(),
    supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", school.id)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>(),
    supabase
      .from("subjects")
      .select("id, name")
      .eq("school_id", school.id)
      .eq("is_active", true)
      .order("name", { ascending: true })
      .returns<{ id: string; name: string }[]>(),
    getTeacherAssignedClassIds(supabase, school.id, session.id, teacher.id),
    supabase
      .from("timetable_entries")
      .select("class_id, subject_id")
      .eq("school_id", school.id)
      .eq("academic_session_id", session.id)
      .returns<{ class_id: string; subject_id: string }[]>(),
    supabase
      .from("teacher_assignments")
      .select("class_id, subject_id")
      .eq("school_id", school.id)
      .eq("academic_session_id", session.id)
      .not("subject_id", "is", null)
      .returns<{ class_id: string; subject_id: string }[]>(),
  ]);

  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );
  const subjectMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s.name]));

  const entries = (entriesRes.data ?? []).map((e) => ({
    ...e,
    class_label: classMap.get(e.class_id) ?? "Class",
    subject_name: subjectMap.get(e.subject_id) ?? "Subject",
  }));

  const assignedClasses = (classesRes.data ?? []).filter((c) =>
    assigned.classIds.includes(c.id)
  );

  // Map each class_id -> unique subject IDs taught in that class (from timetable + teacher assignments)
  const classSubjectSets = new Map<string, Set<string>>();
  for (const row of [...(ttSubjectsRes.data ?? []), ...(assignSubjectsRes.data ?? [])]) {
    if (!row.class_id || !row.subject_id) continue;
    let set = classSubjectSets.get(row.class_id);
    if (!set) {
      set = new Set<string>();
      classSubjectSets.set(row.class_id, set);
    }
    set.add(row.subject_id);
  }
  const classSubjectIds: Record<string, string[]> = {};
  for (const [cid, set] of classSubjectSets.entries()) {
    classSubjectIds[cid] = Array.from(set);
  }

  return NextResponse.json(
    {
      date: logDate,
      entries,
      classes: assignedClasses,
      subjects: subjectsRes.data ?? [],
      classSubjectIds,
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const classId = String(body.class_id ?? "").trim();
  const subjectId = String(body.subject_id ?? "").trim();
  const logDate = String(body.log_date ?? "").trim() || getTodayDateString();
  const periodNo =
    body.period_no === "" || body.period_no === null || body.period_no === undefined
      ? null
      : Math.max(1, Math.min(12, Math.floor(Number(body.period_no))));
  const topicTaught = String(body.topic_taught ?? "").trim().slice(0, 300);
  const classwork = String(body.classwork ?? "").trim().slice(0, 800) || null;
  const homework = String(body.homework ?? "").trim().slice(0, 800) || null;
  const completionStatus = String(body.completion_status ?? "completed")
    .trim()
    .toLowerCase();

  if (!isValidUuid(classId) || !isValidUuid(subjectId) || topicTaught.length < 2) {
    return NextResponse.json(
      { error: "Class, Subject, and Topic taught are required." },
      { status: 400 }
    );
  }
  if (!isValidIsoDate(logDate)) {
    return NextResponse.json({ error: "Invalid log date." }, { status: 400 });
  }
  if (
    !LOGBOOK_COMPLETION_STATUSES.includes(
      completionStatus as LogbookCompletionStatus
    )
  ) {
    return NextResponse.json({ error: "Invalid status." }, { status: 400 });
  }

  const { supabase, school, teacher, session } = auth;
  const assigned = await getTeacherAssignedClassIds(
    supabase,
    school.id,
    session.id,
    teacher.id
  );
  if (!assigned.classIds.includes(classId)) {
    return NextResponse.json(
      { error: "You can only log entries for your assigned classes." },
      { status: 403 }
    );
  }

  const { data: inserted, error } = await supabase
    .from("daily_logbooks")
    .insert({
      school_id: school.id,
      academic_session_id: session.id,
      teacher_id: teacher.id,
      class_id: classId,
      subject_id: subjectId,
      log_date: logDate,
      period_no: periodNo,
      topic_taught: topicTaught,
      classwork,
      homework,
      completion_status: completionStatus,
    })
    .select("id")
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to save log entry: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ entry: inserted }, { status: 201 });
}

export async function DELETE(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") ?? "").trim();
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Valid entry id is required." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("daily_logbooks")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .eq("academic_session_id", auth.session.id)
    .eq("teacher_id", auth.teacher.id)
    .select("id")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!deleted)
    return NextResponse.json({ error: "Entry not found." }, { status: 404 });

  return NextResponse.json({ deleted: true }, { status: 200 });
}
