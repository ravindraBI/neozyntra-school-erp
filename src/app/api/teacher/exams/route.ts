import { NextResponse } from "next/server";
import {
  getTeacherAssignedClassIds,
  requireTeacherApi,
} from "@/lib/auth/require-teacher";

export async function GET() {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  const { supabase, school, teacher, session } = auth;

  const [assigned, examsRes, classesRes, subjectsRes] = await Promise.all([
    getTeacherAssignedClassIds(supabase, school.id, session.id, teacher.id),
    supabase
      .from("exams")
      .select("id, name, exam_type, start_date, end_date, status, passing_percentage")
      .eq("school_id", school.id)
      .eq("academic_session_id", session.id)
      .in("status", ["scheduled", "marks_entry", "published"])
      .order("start_date", { ascending: false })
      .returns<
        {
          id: string;
          name: string;
          exam_type: string;
          start_date: string | null;
          end_date: string | null;
          status: string;
          passing_percentage: number | null;
        }[]
      >(),
    supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", school.id)
      .returns<{ id: string; name: string; section: string }[]>(),
    supabase
      .from("subjects")
      .select("id, name")
      .eq("school_id", school.id)
      .returns<{ id: string; name: string }[]>(),
  ]);

  const exams = examsRes.data ?? [];
  if (exams.length === 0 || assigned.classIds.length === 0) {
    return NextResponse.json({ exams: [], schedules: [] }, { status: 200 });
  }

  const examIds = exams.map((e) => e.id);
  const { data: schedRows } = await supabase
    .from("exam_schedules")
    .select(
      "id, exam_id, class_id, subject_id, exam_date, max_theory_marks, max_practical_marks, passing_marks, include_in_total, include_in_percentage, include_in_result"
    )
    .eq("school_id", school.id)
    .in("exam_id", examIds)
    .in("class_id", assigned.classIds)
    .order("exam_date", { ascending: true })
    .returns<
      {
        id: string;
        exam_id: string;
        class_id: string;
        subject_id: string;
        exam_date: string | null;
        max_theory_marks: number;
        max_practical_marks: number;
        passing_marks: number;
        include_in_total: boolean | null;
        include_in_percentage: boolean | null;
        include_in_result: boolean | null;
      }[]
    >();

  const ctSet = new Set(assigned.classTeacherClassIds);
  const allowedPairs = new Set(
    assigned.assignmentPairs
      .filter((p) => p.subject_id)
      .map((p) => `${p.class_id}::${p.subject_id}`)
  );

  // Allow all subjects of Class Teacher class, or specifically assigned class+subject pairs
  const filteredScheds = (schedRows ?? []).filter(
    (s) =>
      ctSet.has(s.class_id) ||
      allowedPairs.size === 0 ||
      allowedPairs.has(`${s.class_id}::${s.subject_id}`)
  );

  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );
  const subjectMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s.name]));

  const schedules = filteredScheds.map((s) => ({
    ...s,
    class_label: classMap.get(s.class_id) ?? "Class",
    subject_name: subjectMap.get(s.subject_id) ?? "Subject",
  }));

  return NextResponse.json(
    {
      exams,
      schedules,
      classTeacherClassIds: assigned.classTeacherClassIds,
    },
    { status: 200 }
  );
}
