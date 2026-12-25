import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { compareRollNoThenName } from "@/lib/attendance/format";
import {
  evaluateStudentMarks,
  getGradeFromPercentage,
  normalizeGradingScale,
  roundMarks,
  type GradingScaleTier,
} from "@/lib/exams/grading";
import type {
  AllClassesResultsResponse,
  ClassResultsResponse,
  ClassResultStudentRow,
  GradeDistributionBucket,
  StudentExamResultStatus,
  StudentSubjectResult,
} from "@/types/exams";

interface RawSchedule {
  id: string;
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
}

interface RawMark {
  exam_schedule_id: string;
  class_id: string;
  student_id: string;
  theory_marks: number | null;
  practical_marks: number | null;
  total_marks: number | null;
  is_absent: boolean;
}

interface RawStudent {
  id: string;
  admission_no: string;
  scholar_no: string | null;
  full_name: string;
  father_name: string;
  mother_name: string | null;
  dob: string | null;
  phone: string;
}

function buildClassResultPayload(params: {
  school: ClassResultsResponse["school"];
  session: ClassResultsResponse["session"];
  exam: ClassResultsResponse["exam"];
  classItem: ClassResultsResponse["classItem"];
  gradingScale: GradingScaleTier[];
  schedules: ClassResultsResponse["schedules"];
  enrollments: { student_id: string; roll_no: string | null }[];
  studentMap: Map<string, RawStudent>;
  marksByKey: Map<string, RawMark>;
  attAgg: Map<string, { presentWeighted: number; totalDays: number }>;
}): ClassResultsResponse {
  const {
    school,
    session,
    exam,
    classItem,
    gradingScale,
    schedules,
    enrollments,
    studentMap,
    marksByKey,
    attAgg,
  } = params;

  const rollMap = new Map(enrollments.map((e) => [e.student_id, e.roll_no]));

  const totalMaxSum = schedules
    .filter((s) => s.include_in_total)
    .reduce((acc, s) => acc + s.max_total_marks, 0);
  const pctMaxSum = schedules
    .filter((s) => s.include_in_percentage)
    .reduce((acc, s) => acc + s.max_total_marks, 0);
  const resultSchedulesCount = schedules.filter(
    (s) => s.include_in_result
  ).length;

  const studentRows: ClassResultStudentRow[] = [];

  for (const e of enrollments) {
    const st = studentMap.get(e.student_id);
    if (!st) continue;

    let totalObtained = 0;
    let pctObtained = 0;
    let failedResultSubjects = 0;
    let absentResultSubjects = 0;
    let missingResultSubjects = 0;
    let anyEntered = false;

    const subjects: StudentSubjectResult[] = schedules.map((sc) => {
      const m = marksByKey.get(`${st.id}||${sc.id}`);
      if (!m) {
        if (sc.include_in_result) missingResultSubjects += 1;
        return {
          schedule_id: sc.id,
          subject_id: sc.subject_id,
          subject_name: sc.subject_name,
          subject_code: sc.subject_code,
          max_theory: sc.max_theory_marks,
          max_practical: sc.max_practical_marks,
          max_total: sc.max_total_marks,
          passing_marks: sc.passing_marks,
          include_in_total: sc.include_in_total,
          include_in_percentage: sc.include_in_percentage,
          include_in_result: sc.include_in_result,
          entered: false,
          theory_marks: null,
          practical_marks: null,
          total_marks: null,
          is_absent: false,
          grade: null,
          grade_label: null,
          passed: null,
        };
      }

      anyEntered = true;
      const total = m.is_absent
        ? 0
        : m.total_marks !== null
          ? Number(m.total_marks)
          : roundMarks(Number(m.theory_marks ?? 0) + Number(m.practical_marks ?? 0));

      if (sc.include_in_total) {
        totalObtained = roundMarks(totalObtained + total);
      }
      if (sc.include_in_percentage) {
        pctObtained = roundMarks(pctObtained + total);
      }

      const ev = evaluateStudentMarks({
        totalMarks: total,
        maxTotalMarks: sc.max_total_marks,
        passingMarks: sc.passing_marks,
        isAbsent: Boolean(m.is_absent),
        gradingScale,
      });

      if (sc.include_in_result) {
        if (m.is_absent) {
          absentResultSubjects += 1;
        } else if (!ev.passed) {
          failedResultSubjects += 1;
        }
      }

      return {
        schedule_id: sc.id,
        subject_id: sc.subject_id,
        subject_name: sc.subject_name,
        subject_code: sc.subject_code,
        max_theory: sc.max_theory_marks,
        max_practical: sc.max_practical_marks,
        max_total: sc.max_total_marks,
        passing_marks: sc.passing_marks,
        include_in_total: sc.include_in_total,
        include_in_percentage: sc.include_in_percentage,
        include_in_result: sc.include_in_result,
        entered: true,
        theory_marks: m.theory_marks !== null ? Number(m.theory_marks) : null,
        practical_marks:
          m.practical_marks !== null ? Number(m.practical_marks) : null,
        total_marks: total,
        is_absent: Boolean(m.is_absent),
        grade: m.is_absent ? "AB" : ev.code,
        grade_label: ev.label,
        passed: ev.passed,
      };
    });

    const percentage =
      pctMaxSum > 0
        ? Math.round((pctObtained / pctMaxSum) * 10000) / 100
        : 0;
    const overallGrade = getGradeFromPercentage(percentage, gradingScale);

    // Result calculation strictly honors include_in_result + exam.passing_percentage:
    // Absent in a result-required paper => INCOMPLETE (not silently failed/averaged)
    let resultStatus: StudentExamResultStatus = "PENDING";
    if (schedules.length === 0 || (resultSchedulesCount > 0 && missingResultSubjects > 0)) {
      resultStatus = "PENDING";
    } else if (resultSchedulesCount === 0 && !anyEntered) {
      resultStatus = "PENDING";
    } else if (absentResultSubjects > 0) {
      resultStatus = "INCOMPLETE";
    } else if (
      failedResultSubjects > 0 ||
      percentage + 0.001 < exam.passing_percentage
    ) {
      resultStatus = "FAIL";
    } else {
      resultStatus = "PASS";
    }

    const att = attAgg.get(st.id) ?? { presentWeighted: 0, totalDays: 0 };
    const attPct =
      att.totalDays > 0
        ? Math.round((att.presentWeighted / att.totalDays) * 1000) / 10
        : null;

    studentRows.push({
      student_id: st.id,
      admission_no: st.admission_no,
      scholar_no: st.scholar_no,
      roll_no: rollMap.get(st.id) ?? null,
      full_name: st.full_name,
      father_name: st.father_name,
      mother_name: st.mother_name,
      dob: st.dob,
      phone: st.phone,
      subjects,
      totalObtained,
      totalMax: totalMaxSum,
      percentage,
      overallGrade: overallGrade.code,
      overallGradeLabel: overallGrade.label,
      failedSubjectsCount: failedResultSubjects,
      absentSubjectsCount: absentResultSubjects,
      missingSubjectsCount: missingResultSubjects,
      resultStatus,
      rank: null,
      attendance: {
        daysPresent: Math.round(att.presentWeighted * 10) / 10,
        totalDays: att.totalDays,
        attendancePercentage: attPct,
      },
    });
  }

  // Standard competition ranking (1, 2, 2, 4) strictly among PASS students only
  const passSorted = studentRows
    .filter((s) => s.resultStatus === "PASS")
    .sort((a, b) => {
      if (b.percentage !== a.percentage) return b.percentage - a.percentage;
      return b.totalObtained - a.totalObtained;
    });

  let prevPct: number | null = null;
  let prevTotal: number | null = null;
  let currentRank = 0;

  passSorted.forEach((student, idx) => {
    if (
      prevPct === null ||
      student.percentage !== prevPct ||
      student.totalObtained !== prevTotal
    ) {
      currentRank = idx + 1;
      prevPct = student.percentage;
      prevTotal = student.totalObtained;
    }
    student.rank = currentRank;
  });

  studentRows.sort(compareRollNoThenName);

  const passedCount = studentRows.filter((s) => s.resultStatus === "PASS").length;
  const failedCount = studentRows.filter((s) => s.resultStatus === "FAIL").length;
  const incompleteCount = studentRows.filter(
    (s) => s.resultStatus === "INCOMPLETE"
  ).length;
  const pendingCount = studentRows.filter(
    (s) => s.resultStatus === "PENDING"
  ).length;
  const evaluatedRows = studentRows.filter(
    (s) => s.resultStatus === "PASS" || s.resultStatus === "FAIL"
  );
  const appearedRows = studentRows.filter((s) => s.resultStatus !== "PENDING");

  const passPercentage =
    appearedRows.length > 0
      ? Math.round((passedCount / appearedRows.length) * 1000) / 10
      : null;

  const avgSum = evaluatedRows.reduce((acc, s) => acc + s.percentage, 0);
  const classAverage =
    evaluatedRows.length > 0
      ? Math.round((avgSum / evaluatedRows.length) * 100) / 100
      : null;

  let highestTotal: number | null = null;
  let highestPercentage: number | null = null;
  for (const r of appearedRows) {
    if (highestTotal === null || r.totalObtained > highestTotal) {
      highestTotal = r.totalObtained;
    }
    if (highestPercentage === null || r.percentage > highestPercentage) {
      highestPercentage = r.percentage;
    }
  }

  const gradeCounts = new Map<string, number>();
  for (const t of gradingScale) gradeCounts.set(t.grade, 0);
  for (const s of evaluatedRows) {
    gradeCounts.set(s.overallGrade, (gradeCounts.get(s.overallGrade) ?? 0) + 1);
  }
  const gradeDistribution: GradeDistributionBucket[] = gradingScale.map((t) => ({
    grade: t.grade,
    count: gradeCounts.get(t.grade) ?? 0,
  }));

  const topperStudent = passSorted[0] ?? null;

  return {
    school,
    session,
    exam,
    classItem,
    gradingScale,
    schedules,
    students: studentRows,
    summary: {
      totalStudents: studentRows.length,
      appearedCount: appearedRows.length,
      passedCount,
      failedCount,
      incompleteCount,
      pendingCount,
      passPercentage,
      classAverage,
      highestTotal,
      highestMax: totalMaxSum,
      highestPercentage,
      topper: topperStudent
        ? {
            full_name: topperStudent.full_name,
            percentage: topperStudent.percentage,
          }
        : null,
      gradeDistribution,
    },
  };
}

export async function computeExamResults(params: {
  supabase: SupabaseClient;
  schoolId: string;
  fallbackSchool: {
    school_code: string;
    name: string;
    logo_url: string | null;
    address: string | null;
    phone: string | null;
  };
  examId: string;
  classId?: string | null;
  allClasses?: boolean;
}): Promise<
  | { ok: true; single: ClassResultsResponse }
  | { ok: true; multi: AllClassesResultsResponse }
  | { ok: false; status: number; error: string }
> {
  const { supabase, schoolId, fallbackSchool, examId, classId, allClasses } =
    params;

  let schedQuery = supabase
    .from("exam_schedules")
    .select(
      "id, class_id, subject_id, exam_date, start_time, end_time, max_theory_marks, max_practical_marks, passing_marks, include_in_total, include_in_percentage, include_in_result"
    )
    .eq("school_id", schoolId)
    .eq("exam_id", examId)
    .order("exam_date", { ascending: true, nullsFirst: false })
    .order("start_time", { ascending: true, nullsFirst: false });

  if (!allClasses && classId) {
    schedQuery = schedQuery.eq("class_id", classId);
  }

  let marksQuery = supabase
    .from("exam_marks")
    .select(
      "exam_schedule_id, class_id, student_id, theory_marks, practical_marks, total_marks, is_absent"
    )
    .eq("school_id", schoolId)
    .eq("exam_id", examId);

  if (!allClasses && classId) {
    marksQuery = marksQuery.eq("class_id", classId);
  }

  const [schoolRes, settingsRes, examRes, classesRes, schedRes, subjectsRes, marksRes] =
    await Promise.all([
      supabase
        .from("schools")
        .select("school_code, name, logo_url, address, phone")
        .eq("id", schoolId)
        .single<{
          school_code: string;
          name: string;
          logo_url: string | null;
          address: string | null;
          phone: string | null;
        }>(),
      supabase
        .from("school_settings")
        .select("principal_signature_url, school_stamp_url, grading_scale")
        .eq("school_id", schoolId)
        .maybeSingle<{
          principal_signature_url: string | null;
          school_stamp_url: string | null;
          grading_scale: unknown;
        }>(),
      supabase
        .from("exams")
        .select(
          "id, academic_session_id, name, exam_type, start_date, end_date, status, passing_percentage"
        )
        .eq("id", examId)
        .eq("school_id", schoolId)
        .maybeSingle<{
          id: string;
          academic_session_id: string;
          name: string;
          exam_type: string;
          start_date: string | null;
          end_date: string | null;
          status: string;
          passing_percentage: number | null;
        }>(),
      supabase
        .from("classes")
        .select("id, name, section, display_order")
        .eq("school_id", schoolId)
        .order("display_order", { ascending: true })
        .order("name", { ascending: true })
        .order("section", { ascending: true })
        .returns<
          { id: string; name: string; section: string; display_order: number }[]
        >(),
      schedQuery.returns<RawSchedule[]>(),
      supabase
        .from("subjects")
        .select("id, name, code")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string; code: string | null }[]>(),
      marksQuery.returns<RawMark[]>(),
    ]);

  if (!examRes.data) {
    return { ok: false, status: 404, error: "Exam not found." };
  }
  if (schedRes.error) {
    return {
      ok: false,
      status: 500,
      error: `Failed to fetch schedules: ${schedRes.error.message}`,
    };
  }
  if (marksRes.error) {
    return {
      ok: false,
      status: 500,
      error: `Failed to fetch marks: ${marksRes.error.message}`,
    };
  }

  const targetSessionId = examRes.data.academic_session_id;
  const { data: sessionRow } = await supabase
    .from("academic_sessions")
    .select("name")
    .eq("id", targetSessionId)
    .eq("school_id", schoolId)
    .maybeSingle<{ name: string }>();

  const schoolInfo: ClassResultsResponse["school"] = {
    school_code: schoolRes.data?.school_code ?? fallbackSchool.school_code,
    name: schoolRes.data?.name ?? fallbackSchool.name,
    logo_url: schoolRes.data?.logo_url ?? fallbackSchool.logo_url,
    address: schoolRes.data?.address ?? fallbackSchool.address,
    phone: schoolRes.data?.phone ?? fallbackSchool.phone,
    principal_signature_url: settingsRes.data?.principal_signature_url ?? null,
    school_stamp_url: settingsRes.data?.school_stamp_url ?? null,
  };

  const sessionInfo = {
    id: targetSessionId,
    name: sessionRow?.name ?? "Session",
  };
  const gradingScale = normalizeGradingScale(settingsRes.data?.grading_scale);
  const examInfo: ClassResultsResponse["exam"] = {
    id: examRes.data.id,
    name: examRes.data.name,
    exam_type: examRes.data.exam_type,
    start_date: examRes.data.start_date,
    end_date: examRes.data.end_date,
    status: examRes.data.status,
    passing_percentage:
      examRes.data.passing_percentage !== null &&
      examRes.data.passing_percentage !== undefined
        ? Number(examRes.data.passing_percentage)
        : 33,
  };

  const subjectMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s]));
  const classList = classesRes.data ?? [];
  const classMap = new Map(
    classList.map((c) => [c.id, { id: c.id, name: c.name, section: c.section }])
  );

  // Determine target classes
  let targetClassIds: string[];
  if (allClasses) {
    const scheduledSet = new Set((schedRes.data ?? []).map((s) => s.class_id));
    targetClassIds = classList
      .filter((c) => scheduledSet.has(c.id))
      .map((c) => c.id);
  } else {
    if (!classId || !classMap.has(classId)) {
      return { ok: false, status: 404, error: "Class not found." };
    }
    targetClassIds = [classId];
  }

  if (targetClassIds.length === 0) {
    return {
      ok: true,
      multi: {
        school: schoolInfo,
        session: sessionInfo,
        exam: examInfo,
        gradingScale,
        classes: [],
      },
    };
  }

  // Fetch enrollments for target classes in one query
  const { data: enrollData } = await supabase
    .from("student_enrollments")
    .select("class_id, student_id, roll_no")
    .eq("school_id", schoolId)
    .eq("academic_session_id", targetSessionId)
    .eq("enrollment_status", "active")
    .in("class_id", targetClassIds)
    .returns<{ class_id: string; student_id: string; roll_no: string | null }[]>();

  const enrollByClass = new Map<
    string,
    { student_id: string; roll_no: string | null }[]
  >();
  const allStudentIdsSet = new Set<string>();
  for (const e of enrollData ?? []) {
    allStudentIdsSet.add(e.student_id);
    const arr = enrollByClass.get(e.class_id) ?? [];
    arr.push({ student_id: e.student_id, roll_no: e.roll_no });
    enrollByClass.set(e.class_id, arr);
  }

  const allStudentIds = Array.from(allStudentIdsSet);

  // Batch fetch students + attendance
  const [studentsRes, attRes] =
    allStudentIds.length > 0
      ? await Promise.all([
          supabase
            .from("students")
            .select(
              "id, admission_no, scholar_no, full_name, father_name, mother_name, dob, phone"
            )
            .eq("school_id", schoolId)
            .eq("status", "active")
            .in("id", allStudentIds)
            .returns<RawStudent[]>(),
          supabase
            .from("student_attendance")
            .select("student_id, status")
            .eq("school_id", schoolId)
            .eq("academic_session_id", targetSessionId)
            .in("student_id", allStudentIds)
            .returns<{ student_id: string; status: string }[]>(),
        ])
      : [
          { data: [] as RawStudent[] },
          { data: [] as { student_id: string; status: string }[] },
        ];

  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));

  const attAgg = new Map<string, { presentWeighted: number; totalDays: number }>();
  for (const a of attRes.data ?? []) {
    const entry = attAgg.get(a.student_id) ?? {
      presentWeighted: 0,
      totalDays: 0,
    };
    entry.totalDays += 1;
    if (a.status === "present" || a.status === "late") {
      entry.presentWeighted += 1;
    } else if (a.status === "half_day") {
      entry.presentWeighted += 0.5;
    }
    attAgg.set(a.student_id, entry);
  }

  const marksByKey = new Map<string, RawMark>();
  for (const m of marksRes.data ?? []) {
    marksByKey.set(`${m.student_id}||${m.exam_schedule_id}`, m);
  }

  const schedsByClass = new Map<string, ClassResultsResponse["schedules"]>();
  for (const sc of schedRes.data ?? []) {
    const subj = subjectMap.get(sc.subject_id);
    const maxTheory = Number(sc.max_theory_marks);
    const maxPractical = Number(sc.max_practical_marks);
    const arr = schedsByClass.get(sc.class_id) ?? [];
    arr.push({
      id: sc.id,
      subject_id: sc.subject_id,
      subject_name: subj?.name ?? "Subject",
      subject_code: subj?.code ?? null,
      exam_date: sc.exam_date,
      start_time: sc.start_time,
      end_time: sc.end_time,
      max_theory_marks: maxTheory,
      max_practical_marks: maxPractical,
      max_total_marks: maxTheory + maxPractical,
      passing_marks: Number(sc.passing_marks),
      include_in_total: sc.include_in_total !== false,
      include_in_percentage: sc.include_in_percentage !== false,
      include_in_result: sc.include_in_result !== false,
    });
    schedsByClass.set(sc.class_id, arr);
  }

  const computedClasses: ClassResultsResponse[] = targetClassIds.map((cid) =>
    buildClassResultPayload({
      school: schoolInfo,
      session: sessionInfo,
      exam: examInfo,
      classItem: classMap.get(cid)!,
      gradingScale,
      schedules: schedsByClass.get(cid) ?? [],
      enrollments: enrollByClass.get(cid) ?? [],
      studentMap,
      marksByKey,
      attAgg,
    })
  );

  if (allClasses) {
    return {
      ok: true,
      multi: {
        school: schoolInfo,
        session: sessionInfo,
        exam: examInfo,
        gradingScale,
        classes: computedClasses,
      },
    };
  }

  return { ok: true, single: computedClasses[0] };
}
