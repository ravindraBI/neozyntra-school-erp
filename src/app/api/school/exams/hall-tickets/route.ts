import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { compareRollNoThenName } from "@/lib/attendance/format";
import { roundCurrency } from "@/lib/fees/calc";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidUuid } from "@/lib/super-admin/validation";
import type {
  HallTicketsResponse,
  HallTicketStudentRow,
} from "@/types/exams";
import { normalizeHallTicketConfig } from "@/types/exams";

const ALLOWED_ROLES = ["school_admin", "teacher"] as const;

export async function GET(request: Request) {
  const auth = await requireSchoolUser(ALLOWED_ROLES);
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

  const [sessionRes, schoolRes, settingsRes, examRes, classRes, schedRes, subjectsRes, enrollRes] =
    await Promise.all([
      resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
      auth.supabase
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
      auth.supabase
        .from("school_settings")
        .select("principal_signature_url, school_stamp_url, hall_ticket_config")
        .eq("school_id", schoolId)
        .maybeSingle<{
          principal_signature_url: string | null;
          school_stamp_url: string | null;
          hall_ticket_config: unknown;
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
        .select("id, subject_id, exam_date, start_time, end_time, room_no")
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
            room_no: string | null;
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
    ]);

  if (!examRes.data) {
    return NextResponse.json({ error: "Exam not found." }, { status: 404 });
  }
  if (!classRes.data) {
    return NextResponse.json({ error: "Class not found." }, { status: 404 });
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
  const isAdmin = auth.profile.role === "school_admin";

  const [studentsRes, duesRes] =
    studentIds.length > 0
      ? await Promise.all([
          auth.supabase
            .from("students")
            .select("id, admission_no, scholar_no, full_name, father_name, phone, photo_url")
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
                phone: string;
                photo_url: string | null;
              }[]
            >(),
          isAdmin
            ? auth.supabase
                .from("student_fee_dues")
                .select(
                  "student_id, base_amount, concession_amount, net_amount, paid_amount"
                )
                .eq("school_id", schoolId)
                .eq("academic_session_id", targetSessionId)
                .in("status", ["unpaid", "partial"])
                .in("student_id", studentIds)
                .returns<
                  {
                    student_id: string;
                    base_amount: number;
                    concession_amount: number;
                    net_amount: number | null;
                    paid_amount: number;
                  }[]
                >()
            : Promise.resolve({
                data: null as
                  | {
                      student_id: string;
                      base_amount: number;
                      concession_amount: number;
                      net_amount: number | null;
                      paid_amount: number;
                    }[]
                  | null,
              }),
        ])
      : [
          {
            data: [] as {
              id: string;
              admission_no: string;
              scholar_no: string | null;
              full_name: string;
              father_name: string;
              phone: string;
              photo_url: string | null;
            }[],
          },
          {
            data: null,
          },
        ];

  const pendingByStudent = new Map<string, number>();
  if (duesRes.data) {
    for (const d of duesRes.data) {
      const net =
        d.net_amount !== null && d.net_amount !== undefined
          ? Number(d.net_amount)
          : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
      const bal = Math.max(0, roundCurrency(net - Number(d.paid_amount)));
      pendingByStudent.set(
        d.student_id,
        roundCurrency((pendingByStudent.get(d.student_id) ?? 0) + bal)
      );
    }
  }

  const rollMap = new Map(enrollments.map((e) => [e.student_id, e.roll_no]));
  const subjectMap = new Map((subjectsRes.data ?? []).map((s) => [s.id, s]));

  const dateSheet = (schedRes.data ?? []).map((sc) => {
    const subj = subjectMap.get(sc.subject_id);
    return {
      id: sc.id,
      subject_name: subj?.name ?? "Subject",
      subject_code: subj?.code ?? null,
      exam_date: sc.exam_date,
      start_time: sc.start_time,
      end_time: sc.end_time,
      room_no: sc.room_no,
    };
  });

  const students: HallTicketStudentRow[] = (studentsRes.data ?? []).map((st) => ({
    student_id: st.id,
    admission_no: st.admission_no,
    scholar_no: st.scholar_no,
    roll_no: rollMap.get(st.id) ?? null,
    full_name: st.full_name,
    father_name: st.father_name,
    phone: st.phone,
    photo_url: st.photo_url,
    pendingFeeAmount: isAdmin ? pendingByStudent.get(st.id) ?? 0 : null,
  }));

  students.sort(compareRollNoThenName);

  const payload: HallTicketsResponse = {
    school: {
      school_code: schoolRes.data?.school_code ?? auth.school.school_code,
      name: schoolRes.data?.name ?? auth.school.name,
      logo_url: schoolRes.data?.logo_url ?? auth.school.logo_url,
      address: schoolRes.data?.address ?? auth.school.address,
      phone: schoolRes.data?.phone ?? auth.school.phone,
      principal_signature_url: settingsRes.data?.principal_signature_url ?? null,
      school_stamp_url: settingsRes.data?.school_stamp_url ?? null,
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
    hallTicketConfig: normalizeHallTicketConfig(
      settingsRes.data?.hall_ticket_config
    ),
    dateSheet,
    students,
  };

  return NextResponse.json(payload, { status: 200 });
}
