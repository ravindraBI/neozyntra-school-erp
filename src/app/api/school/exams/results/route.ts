import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { compareRollNoThenName } from "@/lib/attendance/format";
import {
  evaluateStudentMarks,
  getGradeFromPercentage,
  roundMarks,
} from "@/lib/exams/grading";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidUuid } from "@/lib/super-admin/validation";
import type {
  ClassResultsResponse,
  ClassResultStudentRow,
  StudentExamResultStatus,
  StudentSubjectResult,
} from "@/types/exams";

const RESULTS_ROLES = ["school_admin", "teacher"] as const;

export async function GET(request: Request) {
  const auth = await requireSchoolUser(RESULTS_ROLES);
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
  if (!isValidUuid(classId)) {
    return NextResponse.json(
      { error: "A valid classId is required." },
      { status: 400 }
    );
  }

  const [sessionRes, schoolRes, examRes, classRes, schedRes, subjectsRes, enrollRes, marksRes] =
    await Promise.all([
      resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
      auth.supabase
        .from("schools")
        .select("name, logo_url, address, phone")
        .eq("id", schoolId)
        .single<{
          name: string;
          logo_url: string | null;
          address: string | null;
          phone: string | null;
        }>(),
      auth.supabase
        .from("exams")
        .select("id, academic_session_id, name, exam_type, start_date, end_date, status")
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
        }>(),
      auth.supabase
        .from("classes")
        .select("id, name, section")
        .eq("id", classId)
        .eq("school_id", schoolId)
        .maybeSingle<{ id: string; name: string; section: string }>(),
      auth.supabase
        .from("exam_schedules")
        .select(
          "id, subject_id, exam_date, start_time, end_time, max_theory_marks, max_practical_marks, passing_marks"
        )
        .eq("school_id", schoolId)
        .eq("exam_id", examId)
        .eq("class_id", classId)
        .order("exam_date", { ascending: true, nullsFirst: false })
        .order("start_time", { ascending: true, nullsFirst: false })
        .returns<
          {
            id: string;
            subject_id: string;
            exam_date: string | null;
            start_time: string | null;
            end_time: string | null;
            max_theory_marks: number;
            max_practical_marks: number;
            passing_marks: number;
          }[]
        >(),
      auth.supabase
        .from("subjects")
        .select("id, name, code")
        .eq("school_id", schoolId)
        .returns<{ id: string; name: string; code: string | null }[]>(),
      auth.supabase
        .from("student_enrollments")
        .select("student_id, roll_no, academic_session_id")
        .eq("school_id", schoolId)
        .eq("class_id", classId)
        .eq("enrollment_status", "active")
        .returns<
          { student_id: string; roll_no: string | null; academic_session_id: string }[]
        >(),
      auth.supabase
        .from("exam_marks")
        .select(
          "exam_schedule_id, student_id, theory_marks, practical_marks, total_marks, is_absent"
        )
        .eq("school_id", schoolId)
        .eq("exam_id", examId)
        .eq("class_id", classId)
        .returns<
          {
            exam_schedule_id: string;
            student_id: string;
            theory_marks: number | null;
            practical_marks: number | null;
            total_marks: number | null;
            is_absent: boolean;
          }[]
        >(),
    ]);

  if (!examRes.data) {
    return NextResponse.json({ error: "Exam not found." }, { status: 404 });
  }
  if (!classRes.data) {
    return NextResponse.json({ error: "Class not found." }, { status: 404 });
  }
  if (schedRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch schedules: ${schedRes.error.message}` },
      { status: 500 }
    );
  }
  if (marksRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch marks: ${marksRes.error.message}` },
      { status: 500 }
    );
  }

  const targetSessionId = examRes.data.academic_session_id;
  const sessionName =
    sessionRes.session?.id === targetSessionId
      ? sessionRes.session.name
      : (
          await auth.supabase
            .from("academic_sessions")
            .select("name")
            .eq("id", targetSessionId)
            .eq("school_id", schoolId)
            .maybeSingle<{ name: string }>()
        ).data?.name ?? "Session";

  const enrollments = (enrollRes.data ?? []).filter(
    (e) => e.academic_session_id === targetSessionId
  );
  const studentIds = enrollments.map((e) => e.student_id);

  const [studentsRes, attendanceRes] =
    studentIds.length > 0
      ? await Promise.all([
          auth.supabase
            .from("students")
            .select("id, admission_no, full_name, father_name, mother_name, dob, phone")
            .eq("school_id", schoolId)
            .eq("status", "active")
            .in("id", studentIds)
            .returns<
              {
                id: string;
                admission_no: string;
                full_name: string;
                father_name: string;
                mother_name: string | null;
                dob: string | null;
                phone: string;
              }[]
            >(),
          auth.supabase
            .from("student_attendance")
            .select("student_id, status")
            .eq("school_id", schoolId)
            .eq("academic_session_id", targetSessionId)
            .in("student_id", studentIds)
            .returns<{ student_id: string; status: string }[]>(),
        ])
      : [
          {
            data: [] as {
              id: string;
              admission_no: string;
              full_name: string;
              father_name: string;
              mother_name: string | null;
              dob: string | null;
              phone: string;
            }[],
          },
          { data: [] as { student_id: string; status: string }[] },
        ];

  const subjectMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s]));
  const rollMap = new Map(enrollments.map((e) => [e.student_id, e.roll_no]));

  const schedules = (schedRes.data ?? []).map((sc) => {
    const subj = subjectMap.get(sc.subject_id);
    const maxTheory = Number(sc.max_theory_marks);
    const maxPractical = Number(sc.max_practical_marks);
    return {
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
    };
  });

  const marksByKey = new Map<
    string,
    {
      theory_marks: number | null;
      practical_marks: number | null;
      total_marks: number | null;
      is_absent: boolean;
    }
  >();
  for (const m of marksRes.data ?? []) {
    marksByKey.set(`${m.student_id}||${m.exam_schedule_id}`, {
      theory_marks: m.theory_marks !== null ? Number(m.theory_marks) : null,
      practical_marks:
        m.practical_marks !== null ? Number(m.practical_marks) : null,
      total_marks: m.total_marks !== null ? Number(m.total_marks) : null,
      is_absent: Boolean(m.is_absent),
    });
  }

  const attAgg = new Map<string, { presentWeighted: number; totalDays: number }>();
  for (const a of attendanceRes.data ?? []) {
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

  const totalMaxAll = schedules.reduce((acc, s) => acc + s.max_total_marks, 0);

  const studentRows: ClassResultStudentRow[] = (studentsRes.data ?? []).map(
    (st) => {
      let totalObtained = 0;
      let failedSubjectsCount = 0;
      let absentSubjectsCount = 0;
      let missingSubjectsCount = 0;

      const subjects: StudentSubjectResult[] = schedules.map((sc) => {
        const m = marksByKey.get(`${st.id}||${sc.id}`);
        if (!m) {
          missingSubjectsCount += 1;
          return {
            schedule_id: sc.id,
            subject_id: sc.subject_id,
            subject_name: sc.subject_name,
            subject_code: sc.subject_code,
            max_theory: sc.max_theory_marks,
            max_practical: sc.max_practical_marks,
            max_total: sc.max_total_marks,
            passing_marks: sc.passing_marks,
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

        const total = m.is_absent
          ? 0
          : m.total_marks !== null
            ? m.total_marks
            : roundMarks((m.theory_marks ?? 0) + (m.practical_marks ?? 0));
        totalObtained = roundMarks(totalObtained + total);

        if (m.is_absent) absentSubjectsCount += 1;

        const ev = evaluateStudentMarks({
          totalMarks: total,
          maxTotalMarks: sc.max_total_marks,
          passingMarks: sc.passing_marks,
          isAbsent: m.is_absent,
        });
        if (!ev.passed) failedSubjectsCount += 1;

        return {
          schedule_id: sc.id,
          subject_id: sc.subject_id,
          subject_name: sc.subject_name,
          subject_code: sc.subject_code,
          max_theory: sc.max_theory_marks,
          max_practical: sc.max_practical_marks,
          max_total: sc.max_total_marks,
          passing_marks: sc.passing_marks,
          entered: true,
          theory_marks: m.theory_marks,
          practical_marks: m.practical_marks,
          total_marks: total,
          is_absent: m.is_absent,
          grade: m.is_absent ? "AB" : ev.code,
          grade_label: ev.label,
          passed: ev.passed,
        };
      });

      const percentage =
        totalMaxAll > 0
          ? Math.round((totalObtained / totalMaxAll) * 10000) / 100
          : 0;
      const overallGrade = getGradeFromPercentage(percentage);

      let resultStatus: StudentExamResultStatus = "PENDING";
      if (schedules.length === 0 || missingSubjectsCount > 0) {
        resultStatus = "PENDING";
      } else if (failedSubjectsCount === 0 && absentSubjectsCount === 0) {
        resultStatus = "PASS";
      } else {
        resultStatus = "FAIL";
      }

      const att = attAgg.get(st.id) ?? { presentWeighted: 0, totalDays: 0 };
      const attPct =
        att.totalDays > 0
          ? Math.round((att.presentWeighted / att.totalDays) * 1000) / 10
          : null;

      return {
        student_id: st.id,
        admission_no: st.admission_no,
        roll_no: rollMap.get(st.id) ?? null,
        full_name: st.full_name,
        father_name: st.father_name,
        mother_name: st.mother_name,
        dob: st.dob,
        phone: st.phone,
        subjects,
        totalObtained,
        totalMax: totalMaxAll,
        percentage,
        overallGrade: overallGrade.code,
        overallGradeLabel: overallGrade.label,
        failedSubjectsCount,
        absentSubjectsCount,
        missingSubjectsCount,
        resultStatus,
        rank: null,
        attendance: {
          daysPresent: Math.round(att.presentWeighted * 10) / 10,
          totalDays: att.totalDays,
          attendancePercentage: attPct,
        },
      };
    }
  );

  // Standard competition ranking (1, 2, 2, 4) strictly among PASS students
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
  const pendingCount = studentRows.filter(
    (s) => s.resultStatus === "PENDING"
  ).length;
  const evaluatedCount = passedCount + failedCount;
  const passPercentage =
    evaluatedCount > 0
      ? Math.round((passedCount / evaluatedCount) * 1000) / 10
      : null;

  const avgSum = studentRows
    .filter((s) => s.resultStatus !== "PENDING")
    .reduce((acc, s) => acc + s.percentage, 0);
  const classAverage =
    evaluatedCount > 0 ? Math.round((avgSum / evaluatedCount) * 100) / 100 : null;

  const topperStudent = passSorted[0] ?? null;

  const response: ClassResultsResponse = {
    school: schoolRes.data ?? {
      name: auth.school.name,
      logo_url: auth.school.logo_url,
      address: auth.school.address,
      phone: auth.school.phone,
    },
    session: { id: targetSessionId, name: sessionName },
    exam: {
      id: examRes.data.id,
      name: examRes.data.name,
      exam_type: examRes.data.exam_type,
      start_date: examRes.data.start_date,
      end_date: examRes.data.end_date,
      status: examRes.data.status,
    },
    classItem: classRes.data,
    schedules,
    students: studentRows,
    summary: {
      totalStudents: studentRows.length,
      passedCount,
      failedCount,
      pendingCount,
      passPercentage,
      classAverage,
      topper: topperStudent
        ? {
            full_name: topperStudent.full_name,
            percentage: topperStudent.percentage,
          }
        : null,
    },
  };

  return NextResponse.json(response, { status: 200 });
}
