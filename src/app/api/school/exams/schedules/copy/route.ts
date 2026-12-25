import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { validateScheduleCopyPayload } from "@/lib/exams/validation";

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

  const validation = validateScheduleCopyPayload(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;

  const [examRes, validClassesRes, sourceRes] = await Promise.all([
    auth.supabase
      .from("exams")
      .select("id, academic_session_id")
      .eq("id", input.exam_id)
      .eq("school_id", schoolId)
      .maybeSingle<{ id: string; academic_session_id: string }>(),
    auth.supabase
      .from("classes")
      .select("id")
      .eq("school_id", schoolId)
      .in("id", [input.source_class_id, ...input.target_class_ids])
      .returns<{ id: string }[]>(),
    auth.supabase
      .from("exam_schedules")
      .select(
        "subject_id, exam_date, start_time, end_time, room_no, max_theory_marks, max_practical_marks, passing_marks, include_in_total, include_in_percentage, include_in_result"
      )
      .eq("school_id", schoolId)
      .eq("exam_id", input.exam_id)
      .eq("class_id", input.source_class_id)
      .returns<
        {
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
        }[]
      >(),
  ]);

  if (!examRes.data) {
    return NextResponse.json({ error: "Exam not found." }, { status: 404 });
  }

  const validSet = new Set((validClassesRes.data ?? []).map((c) => c.id));
  if (!validSet.has(input.source_class_id)) {
    return NextResponse.json(
      { error: "Source class does not belong to your school." },
      { status: 404 }
    );
  }
  const targets = input.target_class_ids.filter((id) => validSet.has(id));
  if (targets.length === 0) {
    return NextResponse.json(
      { error: "No valid target classes found in your school." },
      { status: 404 }
    );
  }

  const sourceRows = sourceRes.data ?? [];
  if (sourceRows.length === 0) {
    return NextResponse.json(
      { error: "Source class has no scheduled subject papers to copy." },
      { status: 400 }
    );
  }

  const upsertRows = targets.flatMap((classId) =>
    sourceRows.map((s) => ({
      school_id: schoolId,
      academic_session_id: examRes.data!.academic_session_id,
      exam_id: input.exam_id,
      class_id: classId,
      subject_id: s.subject_id,
      exam_date: s.exam_date,
      start_time: s.start_time,
      end_time: s.end_time,
      room_no: s.room_no,
      max_theory_marks: s.max_theory_marks,
      max_practical_marks: s.max_practical_marks,
      passing_marks: s.passing_marks,
      include_in_total: s.include_in_total !== false,
      include_in_percentage: s.include_in_percentage !== false,
      include_in_result: s.include_in_result !== false,
    }))
  );

  const { error: upsertErr } = await auth.supabase
    .from("exam_schedules")
    .upsert(upsertRows, { onConflict: "school_id,exam_id,class_id,subject_id" });

  if (upsertErr) {
    return NextResponse.json(
      { error: `Failed to copy schedule: ${upsertErr.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      copiedToClasses: targets.length,
      subjectsPerClass: sourceRows.length,
      totalRows: upsertRows.length,
    },
    { status: 200 }
  );
}
