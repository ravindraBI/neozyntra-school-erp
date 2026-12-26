import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { getDayName, getDayOfWeekFromIsoDate } from "@/lib/timetable/helpers";
import { validateSubstitutionPayload } from "@/lib/timetable/validation";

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

  const validation = validateSubstitutionPayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;
  const dayOfWeek = getDayOfWeekFromIsoDate(input.substitution_date);

  if (dayOfWeek === 0) {
    return NextResponse.json(
      { error: "Substitutions cannot be assigned on Sunday." },
      { status: 400 }
    );
  }

  const [sessionRes, periodRes, classRes, subTeacherRes, subAttRes] =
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
        .from("teachers")
        .select("id, full_name, is_active")
        .eq("id", input.substitute_teacher_id)
        .eq("school_id", schoolId)
        .maybeSingle<{ id: string; full_name: string; is_active: boolean }>(),
      auth.supabase
        .from("staff_attendance")
        .select("status")
        .eq("school_id", schoolId)
        .eq("teacher_id", input.substitute_teacher_id)
        .eq("attendance_date", input.substitution_date)
        .maybeSingle<{ status: string }>(),
    ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  if (!periodRes.data || periodRes.data.is_break) {
    return NextResponse.json(
      { error: "Please select a valid teaching period." },
      { status: 400 }
    );
  }
  if (!classRes.data) {
    return NextResponse.json({ error: "Selected class not found." }, { status: 404 });
  }
  if (!subTeacherRes.data || !subTeacherRes.data.is_active) {
    return NextResponse.json(
      { error: "Selected substitute teacher is not active in your school." },
      { status: 404 }
    );
  }
  if (
    subAttRes.data &&
    ["absent", "on_leave", "half_day"].includes(subAttRes.data.status)
  ) {
    return NextResponse.json(
      {
        error: `${subTeacherRes.data.full_name} is marked "${subAttRes.data.status.replace(
          "_",
          " "
        )}" on ${input.substitution_date} and cannot take proxy duty.`,
      },
      { status: 409 }
    );
  }

  const sessionId = sessionRes.session.id;

  // Verify substitute teacher has no clash in regular timetable or another substitution.
  const [ttClashRes, subClashRes] = await Promise.all([
    auth.supabase
      .from("timetable_entries")
      .select("id, class_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("day_of_week", dayOfWeek)
      .eq("period_id", input.period_id)
      .eq("teacher_id", input.substitute_teacher_id)
      .neq("class_id", input.class_id)
      .maybeSingle<{ id: string; class_id: string }>(),
    auth.supabase
      .from("substitutions")
      .select("id, class_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("substitution_date", input.substitution_date)
      .eq("period_id", input.period_id)
      .eq("substitute_teacher_id", input.substitute_teacher_id)
      .neq("class_id", input.class_id)
      .maybeSingle<{ id: string; class_id: string }>(),
  ]);

  if (ttClashRes.data) {
    const { data: c } = await auth.supabase
      .from("classes")
      .select("name, section")
      .eq("id", ttClashRes.data.class_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ name: string; section: string }>();
    return NextResponse.json(
      {
        error: `${subTeacherRes.data.full_name} is already teaching ${
          c ? `${c.name} - ${c.section}` : "another class"
        } in ${periodRes.data.name} on ${getDayName(dayOfWeek)}.`,
      },
      { status: 409 }
    );
  }

  if (subClashRes.data) {
    const { data: c } = await auth.supabase
      .from("classes")
      .select("name, section")
      .eq("id", subClashRes.data.class_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ name: string; section: string }>();
    return NextResponse.json(
      {
        error: `${subTeacherRes.data.full_name} is already covering ${
          c ? `${c.name} - ${c.section}` : "another class"
        } in ${periodRes.data.name} on ${input.substitution_date}.`,
      },
      { status: 409 }
    );
  }

  const { data: saved, error: saveErr } = await auth.supabase
    .from("substitutions")
    .upsert(
      {
        school_id: schoolId,
        academic_session_id: sessionId,
        substitution_date: input.substitution_date,
        period_id: input.period_id,
        class_id: input.class_id,
        timetable_entry_id: input.timetable_entry_id,
        original_teacher_id: input.original_teacher_id,
        substitute_teacher_id: input.substitute_teacher_id,
        subject_id: input.subject_id,
        reason: input.reason,
        assigned_by: auth.profile.id,
      },
      {
        onConflict:
          "school_id,academic_session_id,substitution_date,period_id,class_id",
      }
    )
    .select(
      "id, substitution_date, period_id, class_id, timetable_entry_id, original_teacher_id, substitute_teacher_id, subject_id, reason"
    )
    .single();

  if (saveErr || !saved) {
    return NextResponse.json(
      { error: `Failed to assign substitution: ${saveErr?.message ?? "Unknown error"}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "SUBSTITUTION_ASSIGNED",
    entity_type: "substitution",
    details: {
      academic_session_id: sessionId,
      substitution_date: input.substitution_date,
      period_name: periodRes.data.name,
      class_label: `${classRes.data.name} - ${classRes.data.section}`,
      substitute_teacher_id: subTeacherRes.data.id,
      substitute_teacher_name: subTeacherRes.data.full_name,
      reason: input.reason,
    },
  });

  return NextResponse.json(
    {
      substitution: saved,
      ...(auditError ? { auditWarning: auditError.message } : {}),
    },
    { status: 200 }
  );
}
