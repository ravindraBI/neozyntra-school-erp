import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { validateScheduleUpsert } from "@/lib/exams/validation";
import { isValidUuid } from "@/lib/super-admin/validation";
import type { ExamScheduleItem, ExamSchedulesResponse } from "@/types/exams";

interface RawScheduleRow {
  id: string;
  school_id: string;
  academic_session_id: string;
  exam_id: string;
  class_id: string;
  subject_id: string;
  exam_date: string | null;
  start_time: string | null;
  end_time: string | null;
  room_no: string | null;
  max_theory_marks: number;
  max_practical_marks: number;
  passing_marks: number;
  include_in_total: boolean | null;
  include_in_percentage: boolean | null;
  include_in_result: boolean | null;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const examId = (searchParams.get("examId") ?? "").trim();
  const classId = (searchParams.get("classId") ?? "").trim();
  const schoolId = auth.school.id;

  if (!isValidUuid(examId)) {
    return NextResponse.json(
      { error: "A valid examId is required." },
      { status: 400 }
    );
  }

  let schedQuery = auth.supabase
    .from("exam_schedules")
    .select(
      "id, school_id, academic_session_id, exam_id, class_id, subject_id, exam_date, start_time, end_time, room_no, max_theory_marks, max_practical_marks, passing_marks, include_in_total, include_in_percentage, include_in_result"
    )
    .eq("school_id", schoolId)
    .eq("exam_id", examId)
    .order("exam_date", { ascending: true, nullsFirst: false })
    .order("start_time", { ascending: true, nullsFirst: false });

  if (classId && classId !== "all" && isValidUuid(classId)) {
    schedQuery = schedQuery.eq("class_id", classId);
  }

  const [examRes, schedRes, classesRes, subjectsRes, marksRes] =
    await Promise.all([
      auth.supabase
        .from("exams")
        .select("id, academic_session_id")
        .eq("id", examId)
        .eq("school_id", schoolId)
        .maybeSingle<{ id: string; academic_session_id: string }>(),
      schedQuery.returns<RawScheduleRow[]>(),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("display_order", { ascending: true })
        .order("name", { ascending: true })
        .order("section", { ascending: true })
        .returns<{ id: string; name: string; section: string }[]>(),
      auth.supabase
        .from("subjects")
        .select(
          "id, name, code, has_practical, include_in_total, include_in_percentage, include_in_result"
        )
        .eq("school_id", schoolId)
        .eq("is_active", true)
        .order("name", { ascending: true })
        .returns<
          {
            id: string;
            name: string;
            code: string | null;
            has_practical: boolean;
            include_in_total: boolean | null;
            include_in_percentage: boolean | null;
            include_in_result: boolean | null;
          }[]
        >(),
      auth.supabase
        .from("exam_marks")
        .select("exam_schedule_id")
        .eq("school_id", schoolId)
        .eq("exam_id", examId)
        .returns<{ exam_schedule_id: string }[]>(),
    ]);

  if (!examRes.data) {
    return NextResponse.json({ error: "Exam not found." }, { status: 404 });
  }
  if (schedRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch exam schedules: ${schedRes.error.message}` },
      { status: 500 }
    );
  }

  const classes = classesRes.data ?? [];
  const subjects = (subjectsRes.data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    code: s.code,
    has_practical: s.has_practical,
    include_in_total: s.include_in_total !== false,
    include_in_percentage: s.include_in_percentage !== false,
    include_in_result: s.include_in_result !== false,
  }));
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  // Count active students per class for this exam's academic session
  const { data: enrollRows } = await auth.supabase
    .from("student_enrollments")
    .select("class_id")
    .eq("school_id", schoolId)
    .eq("academic_session_id", examRes.data.academic_session_id)
    .eq("enrollment_status", "active")
    .returns<{ class_id: string }[]>();

  const activeByClass = new Map<string, number>();
  for (const e of enrollRows ?? []) {
    activeByClass.set(e.class_id, (activeByClass.get(e.class_id) ?? 0) + 1);
  }

  const marksCountBySched = new Map<string, number>();
  for (const m of marksRes.data ?? []) {
    marksCountBySched.set(
      m.exam_schedule_id,
      (marksCountBySched.get(m.exam_schedule_id) ?? 0) + 1
    );
  }

  const schedules: ExamScheduleItem[] = (schedRes.data ?? []).map((row) => {
    const cls = classMap.get(row.class_id);
    const subj = subjectMap.get(row.subject_id);
    const maxTheory = Number(row.max_theory_marks);
    const maxPractical = Number(row.max_practical_marks);
    return {
      ...row,
      max_theory_marks: maxTheory,
      max_practical_marks: maxPractical,
      max_total_marks: maxTheory + maxPractical,
      passing_marks: Number(row.passing_marks),
      include_in_total: row.include_in_total !== false,
      include_in_percentage: row.include_in_percentage !== false,
      include_in_result: row.include_in_result !== false,
      class_name: cls?.name ?? "Unknown",
      class_section: cls?.section ?? "",
      subject_name: subj?.name ?? "Unknown",
      subject_code: subj?.code ?? null,
      subject_has_practical: subj?.has_practical ?? false,
      marks_entered_count: marksCountBySched.get(row.id) ?? 0,
      active_students_count: activeByClass.get(row.class_id) ?? 0,
    };
  });

  const payload: ExamSchedulesResponse = {
    schedules,
    classes,
    subjects,
  };

  return NextResponse.json(payload, { status: 200 });
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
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

  const validation = validateScheduleUpsert(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;

  const [examRes, classRes, subjectRes] = await Promise.all([
    auth.supabase
      .from("exams")
      .select("id, academic_session_id")
      .eq("id", input.exam_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string; academic_session_id: string }>(),
    auth.supabase
      .from("classes")
      .select("id")
      .eq("id", input.class_id)
      .eq("school_id", schoolId)
      .maybeSingle(),
    auth.supabase
      .from("subjects")
      .select(
        "id, has_practical, include_in_total, include_in_percentage, include_in_result"
      )
      .eq("id", input.subject_id)
      .eq("school_id", schoolId)
      .maybeSingle<{
        id: string;
        has_practical: boolean;
        include_in_total: boolean | null;
        include_in_percentage: boolean | null;
        include_in_result: boolean | null;
      }>(),
  ]);

  if (!examRes.data) {
    return NextResponse.json({ error: "Exam not found." }, { status: 404 });
  }
  if (!classRes.data) {
    return NextResponse.json({ error: "Selected class not found." }, { status: 404 });
  }
  if (!subjectRes.data) {
    return NextResponse.json({ error: "Selected subject not found." }, { status: 404 });
  }

  // Auto-default max_practical_marks from subject.has_practical when omitted
  const maxPractical =
    input.max_practical_marks !== null
      ? input.max_practical_marks
      : subjectRes.data.has_practical
        ? 20
        : 0;

  const maxTotal = input.max_theory_marks + maxPractical;
  if (maxTotal <= 0) {
    return NextResponse.json(
      { error: "Total max marks (theory + practical) must be greater than 0." },
      { status: 400 }
    );
  }
  if (input.passing_marks > maxTotal) {
    return NextResponse.json(
      {
        error: `Passing marks (${input.passing_marks}) cannot exceed total max marks (${maxTotal}).`,
      },
      { status: 400 }
    );
  }

  const { data: saved, error: saveErr } = await auth.supabase
    .from("exam_schedules")
    .upsert(
      {
        school_id: schoolId,
        academic_session_id: examRes.data.academic_session_id,
        exam_id: input.exam_id,
        class_id: input.class_id,
        subject_id: input.subject_id,
        exam_date: input.exam_date,
        start_time: input.start_time,
        end_time: input.end_time,
        room_no: input.room_no,
        max_theory_marks: input.max_theory_marks,
        max_practical_marks: maxPractical,
        passing_marks: input.passing_marks,
        include_in_total:
          input.include_in_total !== null
            ? input.include_in_total
            : subjectRes.data.include_in_total !== false,
        include_in_percentage:
          input.include_in_percentage !== null
            ? input.include_in_percentage
            : subjectRes.data.include_in_percentage !== false,
        include_in_result:
          input.include_in_result !== null
            ? input.include_in_result
            : subjectRes.data.include_in_result !== false,
      },
      { onConflict: "school_id,exam_id,class_id,subject_id" }
    )
    .select(
      "id, school_id, academic_session_id, exam_id, class_id, subject_id, exam_date, start_time, end_time, room_no, max_theory_marks, max_practical_marks, passing_marks, include_in_total, include_in_percentage, include_in_result"
    )
    .single<RawScheduleRow>();

  if (saveErr || !saved) {
    return NextResponse.json(
      {
        error: `Failed to save exam schedule: ${
          saveErr?.message ?? "Unknown error"
        }`,
      },
      { status: saveErr?.code === "23505" ? 409 : 500 }
    );
  }

  return NextResponse.json({ schedule: saved }, { status: 200 });
}
