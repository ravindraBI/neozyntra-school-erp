import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { stripSensitiveStudentFieldsForClerk } from "@/lib/auth/rbac";
import { computeAttendancePercentage } from "@/lib/attendance/format";
import {
  getGradeFromPercentage,
  normalizeGradingScale,
  roundMarks,
} from "@/lib/exams/grading";
import { roundCurrency } from "@/lib/fees/calc";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidUuid } from "@/lib/super-admin/validation";
import {
  maskAadhaar,
  MP_STUDENT_SELECT_COLUMNS,
  type FamilyRecord,
  type StudentEnrollmentRecord,
  type StudentOverviewExam,
  type StudentOverviewFeeDue,
  type StudentOverviewReceipt,
  type StudentOverviewResponse,
  type StudentRecord,
  type StudentSiblingSummary,
} from "@/types/students";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid student ID." }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const { searchParams } = new URL(request.url);
  const canViewFees =
    auth.profile.role === "school_admin" || auth.profile.role === "accountant";
  const isAdmin = auth.profile.role === "school_admin";

  // Step 1: Resolve student & session together in parallel
  const [studentRes, sessionRes] = await Promise.all([
    auth.supabase
      .from("students")
      .select(MP_STUDENT_SELECT_COLUMNS)
      .eq("id", id)
      .eq("school_id", schoolId)
      .maybeSingle<StudentRecord>(),
    resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
  ]);

  if (studentRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch student: ${studentRes.error.message}` },
      { status: 500 }
    );
  }
  if (!studentRes.data) {
    return NextResponse.json({ error: "Student not found." }, { status: 404 });
  }

  const rawStudent = studentRes.data;
  const session = sessionRes.session;
  const sessionId = session?.id ?? null;

  // Step 2: Single parallel fan-out for all 360° modules (strictly school_id scoped)
  const [
    enrollRes,
    classesRes,
    familyRes,
    siblingsRes,
    duesRes,
    receiptsRes,
    feeHeadsRes,
    attendanceRes,
    examMarksRes,
    examsRes,
    examSchedulesRes,
    subjectsRes,
    disciplineRes,
    conductRes,
    activitiesRes,
    tcRes,
    settingsRes,
  ] = await Promise.all([
    sessionId
      ? auth.supabase
          .from("student_enrollments")
          .select(
            "id, school_id, academic_session_id, student_id, class_id, roll_no, enrollment_status, created_at"
          )
          .eq("school_id", schoolId)
          .eq("academic_session_id", sessionId)
          .eq("student_id", id)
          .maybeSingle<StudentEnrollmentRecord>()
      : Promise.resolve({ data: null }),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string; section: string }[]>(),
    rawStudent.family_id
      ? auth.supabase
          .from("families")
          .select(
            "id, school_id, family_code, father_name, mother_name, primary_phone, alt_phone, address, created_at"
          )
          .eq("id", rawStudent.family_id)
          .eq("school_id", schoolId)
          .maybeSingle<FamilyRecord>()
      : Promise.resolve({ data: null }),
    rawStudent.family_id
      ? auth.supabase
          .from("students")
          .select("id, admission_no, full_name, status")
          .eq("school_id", schoolId)
          .eq("family_id", rawStudent.family_id)
          .neq("id", id)
          .returns<
        { id: string; admission_no: string; full_name: string; status: string }[]
      >()
      : Promise.resolve({ data: [] }),
    canViewFees && sessionId
      ? auth.supabase
          .from("student_fee_dues")
          .select(
            "id, fee_head_id, billing_period, due_date, base_amount, concession_amount, net_amount, paid_amount, status"
          )
          .eq("school_id", schoolId)
          .eq("academic_session_id", sessionId)
          .eq("student_id", id)
          .order("due_date", { ascending: false })
          .limit(30)
          .returns<
            {
              id: string;
              fee_head_id: string;
              billing_period: string;
              due_date: string;
              base_amount: number;
              concession_amount: number;
              net_amount: number | null;
              paid_amount: number;
              status: string;
            }[]
          >()
      : Promise.resolve({ data: [] }),
    canViewFees && sessionId
      ? auth.supabase
          .from("fee_transactions")
          .select(
            "id, receipt_no, payment_date, total_amount, payment_mode, status"
          )
          .eq("school_id", schoolId)
          .eq("academic_session_id", sessionId)
          .eq("student_id", id)
          .order("payment_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(15)
          .returns<StudentOverviewReceipt[]>()
      : Promise.resolve({ data: [] }),
    canViewFees
      ? auth.supabase
          .from("fee_heads")
          .select("id, name")
          .eq("school_id", schoolId)
          .returns<{ id: string; name: string }[]>()
      : Promise.resolve({ data: [] }),
    (() => {
      let q = auth.supabase
        .from("student_attendance")
        .select("attendance_date, status, remarks")
        .eq("school_id", schoolId)
        .eq("student_id", id)
        .order("attendance_date", { ascending: false });
      if (sessionId) q = q.eq("academic_session_id", sessionId);
      return q.returns<
        { attendance_date: string; status: string; remarks: string | null }[]
      >();
    })(),
    auth.supabase
      .from("exam_marks")
      .select(
        "exam_id, exam_schedule_id, theory_marks, practical_marks, total_marks, is_absent"
      )
      .eq("school_id", schoolId)
      .eq("student_id", id)
      .returns<
        {
          exam_id: string;
          exam_schedule_id: string;
          theory_marks: number | null;
          practical_marks: number | null;
          total_marks: number | null;
          is_absent: boolean;
        }[]
      >(),
    auth.supabase
      .from("exams")
      .select("id, name, exam_type, status, academic_session_id")
      .eq("school_id", schoolId)
      .order("created_at", { ascending: false })
      .returns<
        {
          id: string;
          name: string;
          exam_type: string;
          status: string;
          academic_session_id: string;
        }[]
      >(),
    auth.supabase
      .from("exam_schedules")
      .select(
        "id, exam_id, subject_id, max_theory_marks, max_practical_marks"
      )
      .eq("school_id", schoolId)
      .returns<
        {
          id: string;
          exam_id: string;
          subject_id: string;
          max_theory_marks: number;
          max_practical_marks: number;
        }[]
      >(),
    auth.supabase
      .from("subjects")
      .select("id, name")
      .eq("school_id", schoolId)
      .returns<{ id: string; name: string }[]>(),
    auth.supabase
      .from("discipline_records")
      .select(
        "id, incident_date, category, severity, title, action_taken, status"
      )
      .eq("school_id", schoolId)
      .eq("student_id", id)
      .order("incident_date", { ascending: false })
      .limit(20)
      .returns<StudentOverviewResponse["studentLife"]["discipline"]>(),
    auth.supabase
      .from("conduct_records")
      .select("id, record_date, term, rating, punctuality, behavior_note")
      .eq("school_id", schoolId)
      .eq("student_id", id)
      .order("record_date", { ascending: false })
      .limit(20)
      .returns<StudentOverviewResponse["studentLife"]["conduct"]>(),
    auth.supabase
      .from("student_activities")
      .select(
        "id, activity_name, category, activity_date, level, achievement"
      )
      .eq("school_id", schoolId)
      .eq("student_id", id)
      .order("activity_date", { ascending: false })
      .limit(20)
      .returns<StudentOverviewResponse["studentLife"]["activities"]>(),
    auth.supabase
      .from("tc_records")
      .select(
        "id, tc_number, doc_type, issue_date, date_of_leaving, discontinuation_category, status, reinstated_at, reinstate_reason"
      )
      .eq("school_id", schoolId)
      .eq("student_id", id)
      .order("created_at", { ascending: false })
      .returns<StudentOverviewResponse["tcHistory"]>(),
    auth.supabase
      .from("school_settings")
      .select("grading_scale")
      .eq("school_id", schoolId)
      .maybeSingle<{ grading_scale: unknown }>(),
  ]);

  const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
  const enroll = enrollRes.data ?? null;
  const studentClass = enroll ? classMap.get(enroll.class_id) : undefined;

  // Map sibling class labels if siblings exist
  const siblingRows = siblingsRes.data ?? [];
  const sibEnrollMap = new Map<string, { name: string; section: string }>();
  if (siblingRows.length > 0 && sessionId) {
    const { data: sibEnrolls } = await auth.supabase
      .from("student_enrollments")
      .select("student_id, class_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .in(
        "student_id",
        siblingRows.map((s) => s.id)
      )
      .returns<{ student_id: string; class_id: string }[]>();
    for (const e of sibEnrolls ?? []) {
      const cls = classMap.get(e.class_id);
      if (cls) sibEnrollMap.set(e.student_id, { name: cls.name, section: cls.section });
    }
  }

  const siblings: StudentSiblingSummary[] = siblingRows.map((s) => {
    const cls = sibEnrollMap.get(s.id);
    return {
      id: s.id,
      admission_no: s.admission_no,
      full_name: s.full_name,
      status: s.status,
      class_name: cls?.name ?? null,
      class_section: cls?.section ?? null,
    };
  });

  // Fees aggregation
  const headMap = new Map((feeHeadsRes.data ?? []).map((h) => [h.id, h.name]));
  let totalNet = 0;
  let totalPaid = 0;
  let totalPending = 0;
  const dues: StudentOverviewFeeDue[] = (duesRes.data ?? []).map((d) => {
    const base = Number(d.base_amount);
    const concession = Number(d.concession_amount);
    const net =
      d.net_amount !== null && d.net_amount !== undefined
        ? Number(d.net_amount)
        : roundCurrency(base - concession);
    const paid = Number(d.paid_amount);
    const balance = Math.max(0, roundCurrency(net - paid));
    if (d.status !== "waived") {
      totalNet = roundCurrency(totalNet + net);
      totalPaid = roundCurrency(totalPaid + paid);
      totalPending = roundCurrency(totalPending + balance);
    }
    return {
      id: d.id,
      fee_head_name: headMap.get(d.fee_head_id) ?? "Fee",
      billing_period: d.billing_period,
      due_date: d.due_date,
      net_amount: net,
      paid_amount: paid,
      balance_amount: balance,
      status: d.status,
    };
  });
  const receipts: StudentOverviewReceipt[] = (receiptsRes.data ?? []).map(
    (r) => ({ ...r, total_amount: Number(r.total_amount) })
  );

  // Attendance aggregation
  const attRows = attendanceRes.data ?? [];
  let present = 0;
  let absent = 0;
  let late = 0;
  let half_day = 0;
  let leave = 0;
  let lastAttendanceDate: string | null = null;
  for (const r of attRows) {
    if (r.status === "present") present += 1;
    else if (r.status === "absent") absent += 1;
    else if (r.status === "late") late += 1;
    else if (r.status === "half_day") half_day += 1;
    else if (r.status === "leave") leave += 1;

    if (
      !lastAttendanceDate &&
      (r.status === "present" || r.status === "half_day" || r.status === "late")
    ) {
      lastAttendanceDate = r.attendance_date;
    }
  }
  const markedDays = present + absent + late + half_day + leave;
  const percentage = computeAttendancePercentage({
    present,
    late,
    half_day,
    markedDays,
  });

  // Exam results aggregation
  const examMap = new Map((examsRes.data ?? []).map((e) => [e.id, e]));
  const schedMap = new Map((examSchedulesRes.data ?? []).map((sc) => [sc.id, sc]));
  const subjMap = new Map((subjectsRes.data ?? []).map((sb) => [sb.id, sb.name]));
  const marksByExam = new Map<string, typeof examMarksRes.data>();

  for (const m of examMarksRes.data ?? []) {
    const arr = marksByExam.get(m.exam_id) ?? [];
    arr.push(m);
    marksByExam.set(m.exam_id, arr);
  }

  const examResults: StudentOverviewExam[] = [];
  for (const [examId, marks] of marksByExam.entries()) {
    const ex = examMap.get(examId);
    if (!ex || !marks) continue;
    let totalObt = 0;
    let totalMax = 0;
    const subjects = marks.map((m) => {
      const sc = schedMap.get(m.exam_schedule_id);
      const maxMarks = sc
        ? Number(sc.max_theory_marks ?? 0) + Number(sc.max_practical_marks ?? 0)
        : 0;
      const obt = m.is_absent ? 0 : Number(m.total_marks ?? 0);
      totalObt = roundMarks(totalObt + obt);
      totalMax = roundMarks(totalMax + maxMarks);
      return {
        subject_name: sc ? subjMap.get(sc.subject_id) ?? "Subject" : "Subject",
        theory_marks: m.theory_marks !== null ? Number(m.theory_marks) : null,
        practical_marks:
          m.practical_marks !== null ? Number(m.practical_marks) : null,
        total_marks: m.total_marks !== null ? Number(m.total_marks) : null,
        max_marks: maxMarks,
        is_absent: Boolean(m.is_absent),
      };
    });
    const pct =
      totalMax > 0 ? Math.round((totalObt / totalMax) * 1000) / 10 : null;
    const gradingScale = normalizeGradingScale(settingsRes.data?.grading_scale);
    examResults.push({
      exam_id: examId,
      exam_name: ex.name,
      exam_type: ex.exam_type,
      status: ex.status,
      total_obtained: totalObt,
      total_max: totalMax,
      percentage: pct,
      grade: pct !== null ? getGradeFromPercentage(pct, gradingScale).code : null,
      subjects,
    });
  }

  const isClerk = auth.profile.role === "clerk";
  const masked = isClerk ? null : maskAadhaar(rawStudent.aadhaar_no);
  const safeStudentBase = isClerk
    ? stripSensitiveStudentFieldsForClerk(rawStudent)
    : {
        ...rawStudent,
        aadhaar_no: isAdmin ? rawStudent.aadhaar_no : masked,
      };
  const response: StudentOverviewResponse = {
    student: {
      ...(safeStudentBase as StudentRecord),
      aadhaar_masked: masked,
      aadhaar_restricted: !isAdmin,
    },
    enrollment: enroll
      ? {
          ...enroll,
          class_label: studentClass
            ? `${studentClass.name} - ${studentClass.section}`
            : null,
        }
      : null,
    family: familyRes.data ?? null,
    siblings,
    activeSessionId: sessionId,
    activeSessionName: session?.name ?? null,
    fees: {
      restricted: !canViewFees,
      summary: { totalNet, totalPaid, totalPending },
      dues,
      receipts,
    },
    attendance: {
      present,
      absent,
      late,
      half_day,
      leave,
      markedDays,
      percentage,
      lastAttendanceDate,
      recent: attRows.slice(0, 20),
    },
    examResults,
    studentLife: {
      discipline: disciplineRes.data ?? [],
      conduct: conductRes.data ?? [],
      activities: activitiesRes.data ?? [],
    },
    tcHistory: tcRes.data ?? [],
  };

  return NextResponse.json(response, { status: 200 });
}
