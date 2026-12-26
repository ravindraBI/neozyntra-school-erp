import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { compareRollNoThenName } from "@/lib/attendance/format";
import { normalizeGradingScale, roundMarks } from "@/lib/exams/grading";
import { validateMarksSavePayload } from "@/lib/exams/validation";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { MarksEntryGetResponse, MarksEntryRow } from "@/types/exams";

const MARKS_ROLES = ["school_admin", "supervisor", "teacher"] as const;

export async function GET(request: Request) {
  const auth = await requireSchoolUser(MARKS_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const examScheduleId = (searchParams.get("examScheduleId") ?? "").trim();
  const schoolId = auth.school.id;

  if (!isValidUuid(examScheduleId)) {
    return NextResponse.json(
      { error: "A valid examScheduleId is required." },
      { status: 400 }
    );
  }

  const { data: sched, error: schedErr } = await auth.supabase
    .from("exam_schedules")
    .select(
      "id, school_id, academic_session_id, exam_id, class_id, subject_id, exam_date, start_time, end_time, max_theory_marks, max_practical_marks, passing_marks, include_in_total, include_in_percentage, include_in_result"
    )
    .eq("id", examScheduleId)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      school_id: string;
      academic_session_id: string;
      exam_id: string;
      class_id: string;
      subject_id: string;
      exam_date: string | null;
      start_time: string | null;
      end_time: string | null;
      max_theory_marks: number;
      max_practical_marks: number;
      passing_marks: number;
      include_in_total: boolean | null;
      include_in_percentage: boolean | null;
      include_in_result: boolean | null;
    }>();

  if (schedErr) {
    return NextResponse.json(
      { error: `Failed to fetch exam schedule: ${schedErr.message}` },
      { status: 500 }
    );
  }
  if (!sched) {
    return NextResponse.json(
      { error: "Exam schedule not found." },
      { status: 404 }
    );
  }

  const [examRes, classRes, subjectRes, enrollRes, marksRes, settingsRes] =
    await Promise.all([
      auth.supabase
        .from("exams")
        .select("id, name, status")
        .eq("id", sched.exam_id)
        .eq("school_id", schoolId)
        .maybeSingle<{ id: string; name: string; status: string }>(),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("id", sched.class_id)
        .eq("school_id", schoolId)
        .maybeSingle<{ id: string; name: string; section: string }>(),
      auth.supabase
        .from("subjects")
        .select("id, name, code")
        .eq("id", sched.subject_id)
        .eq("school_id", schoolId)
        .maybeSingle<{ id: string; name: string; code: string | null }>(),
      auth.supabase
        .from("student_enrollments")
        .select("student_id, roll_no")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sched.academic_session_id)
        .eq("class_id", sched.class_id)
        .eq("enrollment_status", "active")
        .returns<{ student_id: string; roll_no: string | null }[]>(),
      auth.supabase
        .from("exam_marks")
        .select(
          "student_id, theory_marks, practical_marks, total_marks, is_absent, remarks, original_marks, is_moderated, moderated_by, moderated_at"
        )
        .eq("school_id", schoolId)
        .eq("exam_schedule_id", examScheduleId)
        .returns<
          {
            student_id: string;
            theory_marks: number | null;
            practical_marks: number | null;
            total_marks: number | null;
            is_absent: boolean;
            remarks: string | null;
            original_marks: number | null;
            is_moderated: boolean | null;
            moderated_by: string | null;
            moderated_at: string | null;
          }[]
        >(),
      auth.supabase
        .from("school_settings")
        .select("grading_scale")
        .eq("school_id", schoolId)
        .maybeSingle<{ grading_scale: unknown }>(),
    ]);

  const gradingScale = normalizeGradingScale(settingsRes.data?.grading_scale);
  const maxTheory = Number(sched.max_theory_marks);
  const maxPractical = Number(sched.max_practical_marks);
  const maxTotal = maxTheory + maxPractical;
  const passingMarks = Number(sched.passing_marks);

  const modUserIds = Array.from(
    new Set(
      (marksRes.data ?? [])
        .map((m) => m.moderated_by)
        .filter((id): id is string => Boolean(id))
    )
  );
  const modNameMap = new Map<string, string>();
  if (modUserIds.length > 0) {
    const { data: modProfiles } = await auth.supabase
      .from("user_profiles")
      .select("id, full_name")
      .eq("school_id", schoolId)
      .in("id", modUserIds)
      .returns<{ id: string; full_name: string }[]>();
    for (const p of modProfiles ?? []) {
      modNameMap.set(p.id, p.full_name);
    }
  }

  const enrollments = enrollRes.data ?? [];
  let students: MarksEntryRow[] = [];

  if (enrollments.length > 0) {
    const studentIds = enrollments.map((e) => e.student_id);
    const { data: studentRows, error: studentsErr } = await auth.supabase
      .from("students")
      .select("id, admission_no, scholar_no, full_name, father_name")
      .eq("school_id", schoolId)
      .eq("status", "active")
      .in("id", studentIds)
      .returns<
        {
          id: string;
          admission_no: string;
          scholar_no: string | null;
          full_name: string;
          father_name: string;
        }[]
      >();

    if (studentsErr) {
      return NextResponse.json(
        { error: `Failed to fetch students: ${studentsErr.message}` },
        { status: 500 }
      );
    }

    const rollMap = new Map(enrollments.map((e) => [e.student_id, e.roll_no]));
    const marksMap = new Map((marksRes.data ?? []).map((m) => [m.student_id, m]));

    students = (studentRows ?? []).map((st) => {
      const m = marksMap.get(st.id);
      const theory =
        m && m.theory_marks !== null && m.theory_marks !== undefined
          ? Number(m.theory_marks)
          : null;
      const practical =
        m && m.practical_marks !== null && m.practical_marks !== undefined
          ? Number(m.practical_marks)
          : null;
      const total = m
        ? m.total_marks !== null && m.total_marks !== undefined
          ? Number(m.total_marks)
          : roundMarks((theory ?? 0) + (practical ?? 0))
        : null;

      return {
        student_id: st.id,
        admission_no: st.admission_no,
        scholar_no: st.scholar_no,
        roll_no: rollMap.get(st.id) ?? null,
        full_name: st.full_name,
        father_name: st.father_name,
        theory_marks: theory,
        practical_marks: practical,
        total_marks: total,
        is_absent: m?.is_absent ?? false,
        remarks: m?.remarks ?? null,
        original_marks:
          m && m.original_marks !== null && m.original_marks !== undefined
            ? Number(m.original_marks)
            : null,
        is_moderated: Boolean(m?.is_moderated),
        moderated_by: m?.moderated_by ?? null,
        moderated_by_name: m?.moderated_by
          ? modNameMap.get(m.moderated_by) ?? null
          : null,
        moderated_at: m?.moderated_at ?? null,
      };
    });

    students.sort(compareRollNoThenName);
  }

  let enteredCount = 0;
  let absentCount = 0;
  let passedCount = 0;
  let failedCount = 0;
  let highestMarks: number | null = null;
  let pctSum = 0;
  let pctCount = 0;

  for (const s of students) {
    const hasEntry =
      s.is_absent || s.theory_marks !== null || s.practical_marks !== null;
    if (!hasEntry) continue;
    enteredCount += 1;

    if (s.is_absent) {
      absentCount += 1;
      failedCount += 1;
      continue;
    }

    const total = s.total_marks ?? 0;
    if (highestMarks === null || total > highestMarks) highestMarks = total;
    if (total + 0.001 >= passingMarks) passedCount += 1;
    else failedCount += 1;

    if (maxTotal > 0) {
      pctSum += (total / maxTotal) * 100;
      pctCount += 1;
    }
  }

  const response: MarksEntryGetResponse = {
    schedule: {
      id: sched.id,
      exam_id: sched.exam_id,
      exam_name: examRes.data?.name ?? "Exam",
      exam_status: examRes.data?.status ?? "draft",
      class_id: sched.class_id,
      class_name: classRes.data?.name ?? "Class",
      class_section: classRes.data?.section ?? "",
      subject_id: sched.subject_id,
      subject_name: subjectRes.data?.name ?? "Subject",
      subject_code: subjectRes.data?.code ?? null,
      exam_date: sched.exam_date,
      start_time: sched.start_time,
      end_time: sched.end_time,
      max_theory_marks: maxTheory,
      max_practical_marks: maxPractical,
      max_total_marks: maxTotal,
      passing_marks: passingMarks,
      include_in_total: sched.include_in_total !== false,
      include_in_percentage: sched.include_in_percentage !== false,
      include_in_result: sched.include_in_result !== false,
      academic_session_id: sched.academic_session_id,
    },
    students,
    gradingScale,
    summary: {
      totalStudents: students.length,
      enteredCount,
      absentCount,
      passedCount,
      failedCount,
      highestMarks,
      averagePercentage:
        pctCount > 0 ? Math.round((pctSum / pctCount) * 10) / 10 : null,
    },
  };

  return NextResponse.json(response, { status: 200 });
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(MARKS_ROLES);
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

  const validation = validateMarksSavePayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;

  const { data: sched, error: schedErr } = await auth.supabase
    .from("exam_schedules")
    .select(
      "id, academic_session_id, exam_id, class_id, subject_id, max_theory_marks, max_practical_marks, passing_marks"
    )
    .eq("id", input.exam_schedule_id)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      academic_session_id: string;
      exam_id: string;
      class_id: string;
      subject_id: string;
      max_theory_marks: number;
      max_practical_marks: number;
      passing_marks: number;
    }>();

  if (schedErr || !sched) {
    return NextResponse.json(
      { error: "Exam schedule not found." },
      { status: 404 }
    );
  }

  const studentIds = input.records.map((r) => r.student_id);

  const [examRes, studentsRes, enrollRes, existingMarksRes] = await Promise.all([
    auth.supabase
      .from("exams")
      .select("id, name, status")
      .eq("id", sched.exam_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string; name: string; status: string }>(),
    auth.supabase
      .from("students")
      .select("id, full_name")
      .eq("school_id", schoolId)
      .in("id", studentIds)
      .returns<{ id: string; full_name: string }[]>(),
    auth.supabase
      .from("student_enrollments")
      .select("student_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sched.academic_session_id)
      .eq("class_id", sched.class_id)
      .in("student_id", studentIds)
      .returns<{ student_id: string }[]>(),
    auth.supabase
      .from("exam_marks")
      .select(
        "student_id, theory_marks, practical_marks, total_marks, is_absent, original_marks, is_moderated, moderated_by, moderated_at"
      )
      .eq("school_id", schoolId)
      .eq("exam_schedule_id", sched.id)
      .in("student_id", studentIds)
      .returns<
        {
          student_id: string;
          theory_marks: number | null;
          practical_marks: number | null;
          total_marks: number | null;
          is_absent: boolean;
          original_marks: number | null;
          is_moderated: boolean | null;
          moderated_by: string | null;
          moderated_at: string | null;
        }[]
      >(),
  ]);

  if (!examRes.data) {
    return NextResponse.json({ error: "Parent exam not found." }, { status: 404 });
  }

  // Published lock: teachers cannot modify marks once published
  if (examRes.data.status === "published" && auth.profile.role === "teacher") {
    return NextResponse.json(
      {
        error:
          "Results are published and locked. Contact School Admin to unlock.",
      },
      { status: 403 }
    );
  }

  const studentNameMap = new Map(
    (studentsRes.data ?? []).map((s) => [s.id, s.full_name])
  );
  const enrolledSet = new Set((enrollRes.data ?? []).map((e) => e.student_id));
  const existingMap = new Map(
    (existingMarksRes.data ?? []).map((m) => [m.student_id, m])
  );
  const maxTheory = Number(sched.max_theory_marks);
  const maxPractical = Number(sched.max_practical_marks);
  const isAdmin = auth.profile.role === "school_admin";

  // Strict server validation per student
  for (const r of input.records) {
    const name = studentNameMap.get(r.student_id);
    if (!name || !enrolledSet.has(r.student_id)) {
      return NextResponse.json(
        {
          error: `One or more students are not enrolled in this class for this exam session.`,
        },
        { status: 400 }
      );
    }

    if (!r.is_absent) {
      if (r.theory_marks !== null) {
        if (r.theory_marks < 0 || r.theory_marks > maxTheory) {
          return NextResponse.json(
            {
              error: `Invalid theory marks for ${name}: ${r.theory_marks} (must be between 0 and ${maxTheory}).`,
            },
            { status: 400 }
          );
        }
      }
      if (r.practical_marks !== null) {
        if (r.practical_marks < 0 || r.practical_marks > maxPractical) {
          return NextResponse.json(
            {
              error: `Invalid practical marks for ${name}: ${r.practical_marks} (must be between 0 and ${maxPractical}).`,
            },
            { status: 400 }
          );
        }
      }
    }
  }

  const nowIso = new Date().toISOString();
  const moderatedChanges: {
    student_id: string;
    student_name: string;
    original_marks: number;
    previous_total: number;
    new_total: number;
    previous_absent: boolean;
    new_absent: boolean;
  }[] = [];

  // Omit total_marks (PostgreSQL generated column).
  // Carry forward moderation fields cleanly so untouched rows are never wiped.
  const upsertRows = input.records.map((r) => {
    const existing = existingMap.get(r.student_id);
    const newTh = r.is_absent ? 0 : r.theory_marks ?? 0;
    const newPr = r.is_absent ? 0 : r.practical_marks ?? 0;
    const newTotal = r.is_absent ? 0 : roundMarks(newTh + newPr);

    let original_marks: number | null =
      existing &&
      existing.original_marks !== null &&
      existing.original_marks !== undefined
        ? Number(existing.original_marks)
        : null;
    let is_moderated = Boolean(existing?.is_moderated);
    let moderated_by = existing?.moderated_by ?? null;
    let moderated_at = existing?.moderated_at ?? null;

    if (isAdmin && existing) {
      const hadPrevMarks =
        existing.is_absent ||
        existing.total_marks !== null ||
        existing.theory_marks !== null ||
        existing.practical_marks !== null;

      if (hadPrevMarks) {
        const prevTotal = existing.is_absent
          ? 0
          : existing.total_marks !== null && existing.total_marks !== undefined
            ? Number(existing.total_marks)
            : roundMarks(
                Number(existing.theory_marks ?? 0) +
                  Number(existing.practical_marks ?? 0)
              );

        const changed =
          Math.abs(prevTotal - newTotal) > 1e-6 ||
          Boolean(existing.is_absent) !== Boolean(r.is_absent);

        if (changed) {
          if (original_marks === null) {
            original_marks = prevTotal;
          }
          is_moderated = true;
          moderated_by = auth.profile.id;
          moderated_at = nowIso;
          moderatedChanges.push({
            student_id: r.student_id,
            student_name: studentNameMap.get(r.student_id) ?? "Student",
            original_marks,
            previous_total: prevTotal,
            new_total: newTotal,
            previous_absent: Boolean(existing.is_absent),
            new_absent: Boolean(r.is_absent),
          });
        }
      }
    }

    return {
      school_id: schoolId,
      academic_session_id: sched.academic_session_id,
      exam_id: sched.exam_id,
      exam_schedule_id: sched.id,
      class_id: sched.class_id,
      subject_id: sched.subject_id,
      student_id: r.student_id,
      theory_marks: newTh,
      practical_marks: newPr,
      is_absent: r.is_absent,
      remarks: r.remarks,
      entered_by: auth.profile.id,
      original_marks,
      is_moderated,
      moderated_by,
      moderated_at,
      updated_at: nowIso,
    };
  });

  const { data: saved, error: upsertErr } = await auth.supabase
    .from("exam_marks")
    .upsert(upsertRows, {
      onConflict: "school_id,exam_schedule_id,student_id",
    })
    .select("student_id")
    .returns<{ student_id: string }[]>();

  if (upsertErr) {
    return NextResponse.json(
      { error: `Failed to save marks: ${upsertErr.message}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  const auditInserts: Record<string, unknown>[] = [
    {
      school_id: schoolId,
      user_id: auth.profile.id,
      action: "EXAM_MARKS_SAVED",
      entity_type: "exam_marks",
      details: {
        exam_id: sched.exam_id,
        exam_name: examRes.data.name,
        exam_schedule_id: sched.id,
        class_id: sched.class_id,
        subject_id: sched.subject_id,
        saved_count: saved?.length ?? upsertRows.length,
        absent_count: input.records.filter((r) => r.is_absent).length,
      },
    },
  ];

  if (moderatedChanges.length > 0) {
    auditInserts.push({
      school_id: schoolId,
      user_id: auth.profile.id,
      action: "EXAM_MARKS_MODERATED",
      entity_type: "exam_marks",
      details: {
        exam_id: sched.exam_id,
        exam_name: examRes.data.name,
        exam_schedule_id: sched.id,
        class_id: sched.class_id,
        subject_id: sched.subject_id,
        moderated_count: moderatedChanges.length,
        changes: moderatedChanges.slice(0, 50),
      },
    });
  }

  const { error: auditError } = await supabaseAdmin
    .from("audit_logs")
    .insert(auditInserts);

  return NextResponse.json(
    {
      savedCount: saved?.length ?? upsertRows.length,
      moderatedCount: moderatedChanges.length,
      ...(auditError ? { auditWarning: auditError.message } : {}),
    },
    { status: 200 }
  );
}
