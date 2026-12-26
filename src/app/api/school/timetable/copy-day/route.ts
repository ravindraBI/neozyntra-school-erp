import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { getDayName } from "@/lib/timetable/helpers";
import { validateCopyDayPayload } from "@/lib/timetable/validation";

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

  const validation = validateCopyDayPayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    input.academic_session_id
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  const sessionId = sessionRes.session.id;

  const [sourceRes, existingTargetRes] = await Promise.all([
    auth.supabase
      .from("timetable_entries")
      .select("period_id, class_id, subject_id, teacher_id, room_no")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("day_of_week", input.sourceDay)
      .returns<
        {
          period_id: string;
          class_id: string;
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
      .in("day_of_week", input.targetDays)
      .returns<
        {
          day_of_week: number;
          period_id: string;
          class_id: string;
          teacher_id: string;
        }[]
      >(),
  ]);

  if (sourceRes.error) {
    return NextResponse.json(
      { error: `Failed to read source day timetable: ${sourceRes.error.message}` },
      { status: 500 }
    );
  }

  const sourceRows = sourceRes.data ?? [];
  if (sourceRows.length === 0) {
    return NextResponse.json(
      { error: `No timetable entries found on ${getDayName(input.sourceDay)} to copy.` },
      { status: 400 }
    );
  }

  const sourceSlotKeys = new Set(
    sourceRows.map((r) => `${r.period_id}||${r.class_id}`)
  );

  // Track teacher occupancy from non-overwritten slots on target days to prevent clashes.
  const targetTeacherBusy = new Set<string>();
  for (const row of existingTargetRes.data ?? []) {
    const slotKey = `${row.period_id}||${row.class_id}`;
    if (!sourceSlotKeys.has(slotKey)) {
      targetTeacherBusy.add(`${row.day_of_week}||${row.period_id}||${row.teacher_id}`);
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

  for (const targetDay of input.targetDays) {
    const placedTeacher = new Set<string>();
    for (const s of sourceRows) {
      const busyKey = `${targetDay}||${s.period_id}||${s.teacher_id}`;
      const localKey = `${s.period_id}||${s.teacher_id}`;
      if (targetTeacherBusy.has(busyKey) || placedTeacher.has(localKey)) {
        skippedClashes += 1;
        continue;
      }
      placedTeacher.add(localKey);
      upsertRows.push({
        school_id: schoolId,
        academic_session_id: sessionId,
        day_of_week: targetDay,
        period_id: s.period_id,
        class_id: s.class_id,
        subject_id: s.subject_id,
        teacher_id: s.teacher_id,
        room_no: s.room_no,
        updated_at: nowIso,
      });
    }
  }

  if (upsertRows.length === 0) {
    return NextResponse.json(
      { error: "All copied slots conflicted with existing unreplaced entries." },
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
      { error: `Failed to copy timetable day: ${upsertErr.message}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "TIMETABLE_DAY_COPIED",
    entity_type: "timetable_entry",
    details: {
      academic_session_id: sessionId,
      source_day: getDayName(input.sourceDay),
      target_days: input.targetDays.map((d) => getDayName(d)),
      copied_count: upsertRows.length,
      skipped_clashes: skippedClashes,
    },
  });

  return NextResponse.json(
    {
      copiedCount: upsertRows.length,
      skippedClashes,
      targetDays: input.targetDays,
    },
    { status: 200 }
  );
}
