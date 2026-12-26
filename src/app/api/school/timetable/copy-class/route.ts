import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidUuid } from "@/lib/super-admin/validation";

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

  const body = (rawBody ?? {}) as Record<string, unknown>;
  const sessionParam =
    typeof body.academic_session_id === "string"
      ? body.academic_session_id
      : null;
  const sourceClassId = String(body.sourceClassId ?? "").trim();
  const targetClassId = String(body.targetClassId ?? "").trim();
  const overwrite = Boolean(body.overwrite);

  if (!isValidUuid(sourceClassId) || !isValidUuid(targetClassId)) {
    return NextResponse.json(
      { error: "Valid source and target classes are required." },
      { status: 400 }
    );
  }
  if (sourceClassId === targetClassId) {
    return NextResponse.json(
      { error: "Source and target classes must be different." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const [sessionRes, classesRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, sessionParam),
    auth.supabase
      .from("classes")
      .select("id, name, section, room_no")
      .eq("school_id", schoolId)
      .in("id", [sourceClassId, targetClassId])
      .returns<
        { id: string; name: string; section: string; room_no: string | null }[]
      >(),
  ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }

  const srcClass = (classesRes.data ?? []).find((c) => c.id === sourceClassId);
  const tgtClass = (classesRes.data ?? []).find((c) => c.id === targetClassId);
  if (!srcClass || !tgtClass) {
    return NextResponse.json(
      { error: "Selected classes do not belong to your school." },
      { status: 404 }
    );
  }

  const sessionId = sessionRes.session.id;

  const [sourceEntriesRes, allEntriesRes] = await Promise.all([
    auth.supabase
      .from("timetable_entries")
      .select("day_of_week, period_id, subject_id, teacher_id, room_no")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("class_id", sourceClassId)
      .returns<
        {
          day_of_week: number;
          period_id: string;
          subject_id: string;
          teacher_id: string;
          room_no: string | null;
        }[]
      >(),
    auth.supabase
      .from("timetable_entries")
      .select("day_of_week, period_id, class_id, teacher_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .returns<
        {
          day_of_week: number;
          period_id: string;
          class_id: string;
          teacher_id: string;
        }[]
      >(),
  ]);

  if (sourceEntriesRes.error) {
    return NextResponse.json(
      { error: `Failed to read source class timetable: ${sourceEntriesRes.error.message}` },
      { status: 500 }
    );
  }

  const sourceEntries = sourceEntriesRes.data ?? [];
  if (sourceEntries.length === 0) {
    return NextResponse.json(
      {
        error: `No timetable slots found for ${srcClass.name} - ${srcClass.section} to copy.`,
      },
      { status: 400 }
    );
  }

  const targetOccupied = new Set<string>();
  const otherTeacherBusy = new Set<string>();

  for (const row of allEntriesRes.data ?? []) {
    if (row.class_id === targetClassId) {
      targetOccupied.add(`${row.day_of_week}||${row.period_id}`);
    } else {
      otherTeacherBusy.add(
        `${row.day_of_week}||${row.period_id}||${row.teacher_id}`
      );
    }
  }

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

  let skippedClashes = 0;
  let skippedExisting = 0;

  for (const s of sourceEntries) {
    const slotKey = `${s.day_of_week}||${s.period_id}`;
    if (!overwrite && targetOccupied.has(slotKey)) {
      skippedExisting += 1;
      continue;
    }
    const busyKey = `${s.day_of_week}||${s.period_id}||${s.teacher_id}`;
    if (otherTeacherBusy.has(busyKey)) {
      skippedClashes += 1;
      continue;
    }
    upsertRows.push({
      school_id: schoolId,
      academic_session_id: sessionId,
      day_of_week: s.day_of_week,
      period_id: s.period_id,
      class_id: targetClassId,
      subject_id: s.subject_id,
      teacher_id: s.teacher_id,
      room_no: tgtClass.room_no ?? s.room_no ?? null,
      updated_at: nowIso,
    });
  }

  if (upsertRows.length === 0) {
    return NextResponse.json(
      {
        error:
          skippedClashes > 0
            ? `All ${skippedClashes} slot(s) were skipped because those teachers are already booked in other classes at the same day/period.`
            : "Target class already has all those slots occupied. Enable overwrite to replace them.",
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
      { error: `Failed to copy class timetable: ${upsertErr.message}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "TIMETABLE_CLASS_COPIED",
    entity_type: "timetable_entry",
    details: {
      academic_session_id: sessionId,
      source_class: `${srcClass.name} - ${srcClass.section}`,
      target_class: `${tgtClass.name} - ${tgtClass.section}`,
      overwrite,
      copied_count: upsertRows.length,
      skipped_clashes: skippedClashes,
      skipped_existing: skippedExisting,
    },
  });

  return NextResponse.json(
    {
      copiedCount: upsertRows.length,
      skippedClashes,
      skippedExisting,
      sourceLabel: `${srcClass.name} - ${srcClass.section}`,
      targetLabel: `${tgtClass.name} - ${tgtClass.section}`,
    },
    { status: 200 }
  );
}
