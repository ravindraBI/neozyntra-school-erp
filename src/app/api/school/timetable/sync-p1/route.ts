import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";

const WEEKDAYS = [1, 2, 3, 4, 5, 6] as const;

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin", "supervisor"]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    rawBody = {};
  }

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const sessionParam =
    typeof body.academic_session_id === "string"
      ? body.academic_session_id
      : null;
  const overwrite = Boolean(body.overwrite);
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    sessionParam
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  const sessionId = sessionRes.session.id;

  const [periodsRes, classesRes, assignmentsRes, subjectsRes] =
    await Promise.all([
      auth.supabase
        .from("school_periods")
        .select("id, period_number, name, is_break, is_active")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .eq("is_break", false)
        .order("period_number", { ascending: true })
        .limit(1)
        .returns<
          {
            id: string;
            period_number: number;
            name: string;
            is_break: boolean;
            is_active: boolean;
          }[]
        >(),
      auth.supabase
        .from("classes")
        .select("id, name, section, room_no")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .returns<
          { id: string; name: string; section: string; room_no: string | null }[]
        >(),
      auth.supabase
        .from("teacher_assignments")
        .select("class_id, teacher_id, subject_id, is_class_teacher")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .returns<
          {
            class_id: string;
            teacher_id: string;
            subject_id: string | null;
            is_class_teacher: boolean;
          }[]
        >(),
      auth.supabase
        .from("subjects")
        .select("id, name")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("name", { ascending: true })
        .returns<{ id: string; name: string }[]>(),
    ]);

  const period1 = periodsRes.data?.[0];
  if (!period1) {
    return NextResponse.json(
      { error: "No active Period 1 found in Bell Schedule. Configure periods first." },
      { status: 400 }
    );
  }

  const fallbackSubjectId = subjectsRes.data?.[0]?.id ?? null;
  if (!fallbackSubjectId) {
    return NextResponse.json(
      { error: "No active subjects found. Add at least one subject first." },
      { status: 400 }
    );
  }

  // Pick class teacher + preferred subject per class
  const assignments = assignmentsRes.data ?? [];
  const classTeacherMap = new Map<
    string,
    { teacher_id: string; subject_id: string }
  >();

  for (const a of assignments) {
    if (!a.is_class_teacher || classTeacherMap.has(a.class_id)) continue;
    // Try to pick a subject this teacher actually teaches in this class
    const matchedSub =
      a.subject_id ||
      assignments.find(
        (x) =>
          x.class_id === a.class_id &&
          x.teacher_id === a.teacher_id &&
          Boolean(x.subject_id)
      )?.subject_id ||
      fallbackSubjectId;
    classTeacherMap.set(a.class_id, {
      teacher_id: a.teacher_id,
      subject_id: matchedSub,
    });
  }

  if (classTeacherMap.size === 0) {
    return NextResponse.json(
      {
        error:
          "No Class Teachers are assigned yet. Assign Class Teachers in Teachers & Staff first.",
      },
      { status: 400 }
    );
  }

  const { data: existingP1 } = await auth.supabase
    .from("timetable_entries")
    .select("day_of_week, class_id, teacher_id")
    .eq("school_id", schoolId)
    .eq("academic_session_id", sessionId)
    .eq("period_id", period1.id)
    .returns<{ day_of_week: number; class_id: string; teacher_id: string }[]>();

  const occupiedSlots = new Set<string>();
  const busyTeachers = new Set<string>();
  for (const e of existingP1 ?? []) {
    occupiedSlots.add(`${e.day_of_week}||${e.class_id}`);
    if (!overwrite) {
      busyTeachers.add(`${e.day_of_week}||${e.teacher_id}`);
    }
  }

  const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
  const nowIso = new Date().toISOString();
  const upsertRows: {
    school_id: string;
    academic_session_id: string;
    day_of_week: number;
    period_id: string;
    class_id: string;
    subject_id: string;
    teacher_id: string;
    room_no: string | null;
    updated_at: string;
  }[] = [];

  let skippedExisting = 0;
  let skippedClashes = 0;

  for (const day of WEEKDAYS) {
    const placedTeacherToday = new Set<string>();
    for (const [classId, info] of classTeacherMap.entries()) {
      const cls = classMap.get(classId);
      if (!cls) continue;
      const slotKey = `${day}||${classId}`;
      if (!overwrite && occupiedSlots.has(slotKey)) {
        skippedExisting += 1;
        continue;
      }
      const busyKey = `${day}||${info.teacher_id}`;
      if (busyTeachers.has(busyKey) || placedTeacherToday.has(info.teacher_id)) {
        skippedClashes += 1;
        continue;
      }
      placedTeacherToday.add(info.teacher_id);
      upsertRows.push({
        school_id: schoolId,
        academic_session_id: sessionId,
        day_of_week: day,
        period_id: period1.id,
        class_id: classId,
        subject_id: info.subject_id,
        teacher_id: info.teacher_id,
        room_no: cls.room_no,
        updated_at: nowIso,
      });
    }
  }

  if (upsertRows.length === 0) {
    return NextResponse.json(
      {
        error:
          skippedExisting > 0
            ? "All Period 1 slots for assigned Class Teachers are already filled. Enable overwrite to replace them."
            : "No Period 1 slots could be synced due to teacher clashes.",
      },
      { status: 409 }
    );
  }

  const { error: upsertErr } = await auth.supabase
    .from("timetable_entries")
    .upsert(upsertRows, {
      onConflict: "school_id,academic_session_id,day_of_week,period_id,class_id",
    });

  if (upsertErr) {
    return NextResponse.json(
      { error: `Failed to sync Period 1: ${upsertErr.message}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "TIMETABLE_SYNCED_P1",
    entity_type: "timetable_entry",
    details: {
      academic_session_id: sessionId,
      period_name: period1.name,
      overwrite,
      class_teachers_count: classTeacherMap.size,
      synced_slots: upsertRows.length,
      skipped_existing: skippedExisting,
      skipped_clashes: skippedClashes,
    },
  });

  return NextResponse.json(
    {
      periodName: period1.name,
      syncedCount: upsertRows.length,
      skippedExisting,
      skippedClashes,
    },
    { status: 200 }
  );
}
