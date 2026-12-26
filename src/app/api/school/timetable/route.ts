import { NextResponse } from "next/server";
import {
  requireSchoolUser,
  resolvePrefetchedSession,
} from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidUuid } from "@/lib/super-admin/validation";
import { getDayName } from "@/lib/timetable/helpers";
import { validateTimetablePayload } from "@/lib/timetable/validation";
import type {
  SchoolPeriodRecord,
  TimetableEntryItem,
  TimetableGetResponse,
} from "@/types/timetable";

const PRIVATE_CACHE_HEADERS = {
  "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
};

interface RawTimetableRow {
  id: string;
  school_id: string;
  academic_session_id: string;
  day_of_week: number;
  period_id: string;
  class_id: string;
  subject_id: string;
  teacher_id: string;
  room_no: string | null;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = auth.school.id;
  const dayParam = searchParams.get("dayOfWeek");
  const classId = (searchParams.get("classId") ?? "").trim();
  const teacherId = (searchParams.get("teacherId") ?? "").trim();

  const sessionRes = resolvePrefetchedSession(
    auth.sessions,
    auth.activeSession,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  const activeSession = sessionRes.session;

  let entriesQuery = activeSession
    ? auth.supabase
        .from("timetable_entries")
        .select(
          "id, school_id, academic_session_id, day_of_week, period_id, class_id, subject_id, teacher_id, room_no"
        )
        .eq("school_id", schoolId)
        .eq("academic_session_id", activeSession.id)
    : null;

  if (entriesQuery) {
    if (dayParam) {
      const d = Number(dayParam);
      if (Number.isInteger(d) && d >= 1 && d <= 6) {
        entriesQuery = entriesQuery.eq("day_of_week", d);
      }
    }
    if (classId && isValidUuid(classId)) {
      entriesQuery = entriesQuery.eq("class_id", classId);
    }
    if (teacherId && isValidUuid(teacherId)) {
      entriesQuery = entriesQuery.eq("teacher_id", teacherId);
    }
  }

  // Single parallel wave — no sequential wait for entries after metadata
  const [periodsRes, classesRes, subjectsRes, teachersRes, entryRes] =
    await Promise.all([
      auth.supabase
        .from("school_periods")
        .select(
          "id, school_id, wing, period_number, name, start_time, end_time, is_break, is_active, created_at"
        )
        .eq("school_id", schoolId)
        .order("period_number", { ascending: true })
        .order("start_time", { ascending: true })
        .returns<SchoolPeriodRecord[]>(),
      auth.supabase
        .from("classes")
        .select("id, name, section, room_no, wing")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("display_order", { ascending: true })
        .order("name", { ascending: true })
        .order("section", { ascending: true })
        .returns<
          {
            id: string;
            name: string;
            section: string;
            room_no: string | null;
            wing: string | null;
          }[]
        >(),
      auth.supabase
        .from("subjects")
        .select("id, name, code")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("name", { ascending: true })
        .returns<{ id: string; name: string; code: string | null }[]>(),
      auth.supabase
        .from("teachers")
        .select("id, full_name, emp_code, specialization")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("full_name", { ascending: true })
        .returns<
          {
            id: string;
            full_name: string;
            emp_code: string | null;
            specialization: string | null;
          }[]
        >(),
      entriesQuery
        ? entriesQuery.returns<RawTimetableRow[]>()
        : Promise.resolve({ data: [] as RawTimetableRow[], error: null }),
    ]);

  if (periodsRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch periods: ${periodsRes.error.message}` },
      { status: 500 }
    );
  }
  if (entryRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch timetable entries: ${entryRes.error.message}` },
      { status: 500 }
    );
  }

  const periods = periodsRes.data ?? [];
  const classes = classesRes.data ?? [];
  const subjects = subjectsRes.data ?? [];
  const teachers = teachersRes.data ?? [];

  if (!activeSession) {
    const empty: TimetableGetResponse = {
      activeSessionId: null,
      activeSessionName: null,
      entries: [],
      periods,
      classes,
      subjects,
      teachers,
    };
    return NextResponse.json(empty, {
      status: 200,
      headers: PRIVATE_CACHE_HEADERS,
    });
  }

  const periodMap = new Map(periods.map((p) => [p.id, p]));
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));

  const entries: TimetableEntryItem[] = (entryRes.data ?? []).map((row) => {
    const p = periodMap.get(row.period_id);
    const c = classMap.get(row.class_id);
    const s = subjectMap.get(row.subject_id);
    const t = teacherMap.get(row.teacher_id);
    return {
      ...row,
      class_name: c?.name ?? "Unknown",
      class_section: c?.section ?? "",
      class_room_no: c?.room_no ?? null,
      subject_name: s?.name ?? "Unknown",
      subject_code: s?.code ?? null,
      teacher_name: t?.full_name ?? "Unknown",
      period_name: p?.name ?? "Period",
      period_number: p?.period_number ?? 99,
      start_time: p?.start_time ?? "00:00:00",
      end_time: p?.end_time ?? "00:00:00",
      is_break: p?.is_break ?? false,
    };
  });

  entries.sort((a, b) => {
    if (a.day_of_week !== b.day_of_week) return a.day_of_week - b.day_of_week;
    return a.period_number - b.period_number;
  });

  const payload: TimetableGetResponse = {
    activeSessionId: activeSession.id,
    activeSessionName: activeSession.name,
    entries,
    periods,
    classes,
    subjects,
    teachers,
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: PRIVATE_CACHE_HEADERS,
  });
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin", "supervisor"]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const validation = validateTimetablePayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;

  const [sessionRes, periodRes, classRes, subjectRes, teacherRes] =
    await Promise.all([
      resolveSchoolSession(auth.supabase, schoolId, input.academic_session_id),
      auth.supabase
        .from("school_periods")
        .select("id, name, is_break")
        .eq("id", input.period_id)
        .eq("school_id", schoolId)
        .maybeSingle<{ id: string; name: string; is_break: boolean }>(),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("id", input.class_id)
        .eq("school_id", schoolId)
        .maybeSingle<{ id: string; name: string; section: string }>(),
      auth.supabase
        .from("subjects")
        .select("id, name")
        .eq("id", input.subject_id)
        .eq("school_id", schoolId)
        .maybeSingle<{ id: string; name: string }>(),
      auth.supabase
        .from("teachers")
        .select("id, full_name")
        .eq("id", input.teacher_id)
        .eq("school_id", schoolId)
        .maybeSingle<{ id: string; full_name: string }>(),
    ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  if (!periodRes.data) {
    return NextResponse.json({ error: "Selected period not found." }, { status: 404 });
  }
  if (periodRes.data.is_break) {
    return NextResponse.json(
      { error: "Cannot schedule a class during a break period." },
      { status: 400 }
    );
  }
  if (!classRes.data) {
    return NextResponse.json({ error: "Selected class not found." }, { status: 404 });
  }
  if (!subjectRes.data) {
    return NextResponse.json({ error: "Selected subject not found." }, { status: 404 });
  }
  if (!teacherRes.data) {
    return NextResponse.json({ error: "Selected teacher not found." }, { status: 404 });
  }

  const sessionId = sessionRes.session.id;

  // Strict server-side teacher clash detection
  const { data: conflict, error: clashErr } = await auth.supabase
    .from("timetable_entries")
    .select("id, class_id")
    .eq("school_id", schoolId)
    .eq("academic_session_id", sessionId)
    .eq("day_of_week", input.day_of_week)
    .eq("period_id", input.period_id)
    .eq("teacher_id", input.teacher_id)
    .neq("class_id", input.class_id)
    .maybeSingle<{ id: string; class_id: string }>();

  if (clashErr) {
    return NextResponse.json(
      { error: `Failed to verify teacher clashes: ${clashErr.message}` },
      { status: 500 }
    );
  }

  if (conflict) {
    const { data: conflictClass } = await auth.supabase
      .from("classes")
      .select("name, section")
      .eq("id", conflict.class_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ name: string; section: string }>();

    const clashClassLabel = conflictClass
      ? `${conflictClass.name} - ${conflictClass.section}`
      : "another class";

    return NextResponse.json(
      {
        error: `Clash detected: ${teacherRes.data.full_name} is already teaching ${clashClassLabel} in ${periodRes.data.name} on ${getDayName(input.day_of_week)}.`,
      },
      { status: 409 }
    );
  }

  const nowIso = new Date().toISOString();
  const { data: saved, error: saveErr } = await auth.supabase
    .from("timetable_entries")
    .upsert(
      {
        school_id: schoolId,
        academic_session_id: sessionId,
        day_of_week: input.day_of_week,
        period_id: input.period_id,
        class_id: input.class_id,
        subject_id: input.subject_id,
        teacher_id: input.teacher_id,
        room_no: input.room_no,
        updated_at: nowIso,
      },
      {
        onConflict: "school_id,academic_session_id,day_of_week,period_id,class_id",
      }
    )
    .select(
      "id, school_id, academic_session_id, day_of_week, period_id, class_id, subject_id, teacher_id, room_no"
    )
    .single<RawTimetableRow>();

  if (saveErr || !saved) {
    return NextResponse.json(
      { error: `Failed to save timetable slot: ${saveErr?.message ?? "Unknown error"}` },
      { status: saveErr?.code === "23505" ? 409 : 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "TIMETABLE_UPDATED",
    entity_type: "timetable_entry",
    details: {
      academic_session_id: sessionId,
      day_of_week: input.day_of_week,
      day_name: getDayName(input.day_of_week),
      period_name: periodRes.data.name,
      class_label: `${classRes.data.name} - ${classRes.data.section}`,
      subject_name: subjectRes.data.name,
      teacher_name: teacherRes.data.full_name,
    },
  });

  return NextResponse.json(
    {
      entry: saved,
      ...(auditError ? { auditWarning: auditError.message } : {}),
    },
    { status: 200 }
  );
}
