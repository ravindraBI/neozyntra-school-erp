import { NextResponse } from "next/server";
import {
  requirePortalSession,
  resolveAuthorizedPortalChild,
} from "@/lib/auth/portal-session";
import { computeExamResults } from "@/lib/exams/results-server";
import { normalizeHallTicketConfig } from "@/types/exams";
import type {
  PortalAcademicsResponse,
  PortalExamResultCard,
  PortalHallTicketExam,
} from "@/types/portal";

const NO_CACHE = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const auth = await requirePortalSession();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const resolved = resolveAuthorizedPortalChild(
    auth.ctx,
    searchParams.get("studentId")
  );
  if (!resolved.ok) return resolved.response;

  const { supabaseAdmin, school, activeSession } = auth.ctx;
  const child = resolved.child;

  const [settingsRes, stuParentsRes, examsRes, subjectsRes] = await Promise.all([
    supabaseAdmin
      .from("school_settings")
      .select("principal_signature_url, school_stamp_url, hall_ticket_config")
      .eq("school_id", school.id)
      .maybeSingle<{
        principal_signature_url: string | null;
        school_stamp_url: string | null;
        hall_ticket_config: unknown;
      }>(),
    supabaseAdmin
      .from("students")
      .select("father_name, mother_name")
      .eq("id", child.id)
      .eq("school_id", school.id)
      .maybeSingle<{ father_name: string; mother_name: string | null }>(),
    activeSession
      ? supabaseAdmin
          .from("exams")
          .select("id, name, exam_type, start_date, end_date, status")
          .eq("school_id", school.id)
          .eq("academic_session_id", activeSession.id)
          .in("status", ["published", "scheduled"])
          .order("start_date", { ascending: false, nullsFirst: false })
          .returns<
            {
              id: string;
              name: string;
              exam_type: string;
              start_date: string | null;
              end_date: string | null;
              status: string;
            }[]
          >()
      : Promise.resolve({
          data: [] as {
            id: string;
            name: string;
            exam_type: string;
            start_date: string | null;
            end_date: string | null;
            status: string;
          }[],
        }),
    supabaseAdmin
      .from("subjects")
      .select("id, name, code")
      .eq("school_id", school.id)
      .returns<{ id: string; name: string; code: string | null }[]>(),
  ]);

  const schoolPayload: PortalAcademicsResponse["school"] = {
    ...school,
    principal_signature_url: settingsRes.data?.principal_signature_url ?? null,
    school_stamp_url: settingsRes.data?.school_stamp_url ?? null,
  };
  const studentPayload: PortalAcademicsResponse["student"] = {
    ...child,
    father_name: stuParentsRes.data?.father_name ?? auth.ctx.family.father_name,
    mother_name: stuParentsRes.data?.mother_name ?? auth.ctx.family.mother_name,
  };

  if (!activeSession || !child.class_id) {
    const empty: PortalAcademicsResponse = {
      school: schoolPayload,
      session: activeSession
        ? { id: activeSession.id, name: activeSession.name }
        : null,
      student: studentPayload,
      publishedResults: [],
      upcomingExams: [],
    };
    return NextResponse.json(empty, { status: 200, headers: NO_CACHE });
  }

  const allExams = examsRes.data ?? [];
  const publishedExams = allExams.filter((e) => e.status === "published");
  const scheduledExams = allExams.filter((e) => e.status === "scheduled");

  const htConfig = normalizeHallTicketConfig(settingsRes.data?.hall_ticket_config);
  const subjectMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s]));

  // Compute published exam results & upcoming date sheets in parallel
  const [publishedResultsRaw, scheduledSheetsRes] = await Promise.all([
    Promise.all(
      publishedExams.map((ex) =>
        computeExamResults({
          supabase: supabaseAdmin,
          schoolId: school.id,
          fallbackSchool: school,
          examId: ex.id,
          classId: child.class_id,
        })
      )
    ),
    scheduledExams.length > 0
      ? supabaseAdmin
          .from("exam_schedules")
          .select("id, exam_id, subject_id, exam_date, start_time, end_time, room_no")
          .eq("school_id", school.id)
          .eq("class_id", child.class_id)
          .in(
            "exam_id",
            scheduledExams.map((e) => e.id)
          )
          .order("exam_date", { ascending: true, nullsFirst: false })
          .order("start_time", { ascending: true, nullsFirst: false })
          .returns<
            {
              id: string;
              exam_id: string;
              subject_id: string;
              exam_date: string | null;
              start_time: string | null;
              end_time: string | null;
              room_no: string | null;
            }[]
          >()
      : Promise.resolve({
          data: [] as {
            id: string;
            exam_id: string;
            subject_id: string;
            exam_date: string | null;
            start_time: string | null;
            end_time: string | null;
            room_no: string | null;
          }[],
        }),
  ]);

  // Strictly extract ONLY the authorized child's own marks row (never expose classmates or topper names!)
  const publishedResults: PortalExamResultCard[] = [];
  for (const res of publishedResultsRaw) {
    if (!res.ok || !("single" in res)) continue;
    const single = res.single;
    if (single.exam.status !== "published") continue;
    const myRow = single.students.find((s) => s.student_id === child.id);
    if (!myRow || single.schedules.length === 0) continue;

    publishedResults.push({
      exam: {
        id: single.exam.id,
        name: single.exam.name,
        exam_type: single.exam.exam_type,
        start_date: single.exam.start_date,
        end_date: single.exam.end_date,
        passing_percentage: single.exam.passing_percentage,
      },
      classLabel: `${single.classItem.name} - ${single.classItem.section}`,
      sessionName: single.session.name,
      gradingScale: single.gradingScale,
      student: {
        student_id: myRow.student_id,
        full_name: myRow.full_name,
        admission_no: myRow.admission_no,
        scholar_no: myRow.scholar_no,
        roll_no: myRow.roll_no,
        father_name: myRow.father_name,
        mother_name: myRow.mother_name,
        dob: myRow.dob,
        photo_url: child.photo_url,
        subjects: myRow.subjects.map((sub) => ({
          schedule_id: sub.schedule_id,
          subject_name: sub.subject_name,
          subject_code: sub.subject_code,
          max_theory: sub.max_theory,
          max_practical: sub.max_practical,
          max_total: sub.max_total,
          passing_marks: sub.passing_marks,
          include_in_total: sub.include_in_total,
          include_in_percentage: sub.include_in_percentage,
          include_in_result: sub.include_in_result,
          entered: sub.entered,
          theory_marks: sub.theory_marks,
          practical_marks: sub.practical_marks,
          total_marks: sub.total_marks,
          is_absent: sub.is_absent,
          grade: sub.grade,
          passed: sub.passed,
        })),
        totalObtained: myRow.totalObtained,
        totalMax: myRow.totalMax,
        percentage: myRow.percentage,
        overallGrade: myRow.overallGrade,
        overallGradeLabel: myRow.overallGradeLabel,
        resultStatus: myRow.resultStatus,
        rank: myRow.rank,
        attendance: myRow.attendance,
      },
      classStats: {
        totalStudents: single.summary.totalStudents,
        classAverage: single.summary.classAverage,
        highestPercentage: single.summary.highestPercentage,
      },
    });
  }

  const sheetsByExam = new Map<string, PortalHallTicketExam["dateSheet"]>();
  for (const sc of scheduledSheetsRes.data ?? []) {
    const subj = subjectMap.get(sc.subject_id);
    const list = sheetsByExam.get(sc.exam_id) ?? [];
    list.push({
      id: sc.id,
      subject_name: subj?.name ?? "Subject",
      subject_code: subj?.code ?? null,
      exam_date: sc.exam_date,
      start_time: sc.start_time,
      end_time: sc.end_time,
      room_no: sc.room_no,
    });
    sheetsByExam.set(sc.exam_id, list);
  }

  const upcomingExams: PortalHallTicketExam[] = scheduledExams
    .map((ex) => ({
      exam: {
        id: ex.id,
        name: ex.name,
        exam_type: ex.exam_type,
        start_date: ex.start_date,
        end_date: ex.end_date,
      },
      dateSheet: sheetsByExam.get(ex.id) ?? [],
      hallTicketConfig: {
        accentColor: htConfig.accentColor,
        showPhoto: htConfig.showPhoto,
        showScholarNo: htConfig.showScholarNo,
        showQR: htConfig.showQR,
        instructions: htConfig.instructions,
      },
    }))
    .filter((ex) => ex.dateSheet.length > 0);

  const payload: PortalAcademicsResponse = {
    school: schoolPayload,
    session: { id: activeSession.id, name: activeSession.name },
    student: studentPayload,
    publishedResults,
    upcomingExams,
  };

  return NextResponse.json(payload, { status: 200, headers: NO_CACHE });
}
