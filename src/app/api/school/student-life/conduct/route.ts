import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import { CONDUCT_RATINGS, type ConductRecordItem } from "@/types/sprint4d";

interface ConductRow {
  id: string;
  student_id: string;
  class_id: string | null;
  record_date: string;
  term: string;
  rating: string;
  punctuality: string | null;
  behavior_note: string | null;
  strengths: string | null;
  created_at: string;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const classId = (searchParams.get("classId") ?? "").trim();
  const term = (searchParams.get("term") ?? "").trim();
  const rating = (searchParams.get("rating") ?? "").trim();
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  const sessionId = sessionRes.session?.id ?? null;

  let query = auth.supabase
    .from("conduct_records")
    .select(
      "id, student_id, class_id, record_date, term, rating, punctuality, behavior_note, strengths, created_at"
    )
    .eq("school_id", schoolId)
    .order("record_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (sessionId) query = query.eq("academic_session_id", sessionId);
  if (isValidUuid(classId)) query = query.eq("class_id", classId);
  if (term && term !== "all") query = query.eq("term", term);
  if (rating && rating !== "all") query = query.eq("rating", rating);

  const [recordsRes, classesRes] = await Promise.all([
    query.returns<ConductRow[]>(),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>(),
  ]);

  if (recordsRes.error) {
    return NextResponse.json(
      { error: `Failed to load conduct records: ${recordsRes.error.message}` },
      { status: 500 }
    );
  }

  const rows = recordsRes.data ?? [];
  const studentIds = Array.from(new Set(rows.map((r) => r.student_id)));
  const studentsRes =
    studentIds.length > 0
      ? await auth.supabase
          .from("students")
          .select("id, full_name, admission_no")
          .eq("school_id", schoolId)
          .in("id", studentIds)
          .returns<{ id: string; full_name: string; admission_no: string }[]>()
      : { data: [] };

  const studentMap = new Map((studentsRes.data ?? []).map((s) => [s.id, s]));
  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );

  const records: ConductRecordItem[] = rows.map((r) => {
    const st = studentMap.get(r.student_id);
    return {
      ...r,
      student_name: st?.full_name ?? "Student",
      admission_no: st?.admission_no ?? "-",
      class_label: r.class_id ? classMap.get(r.class_id) ?? "Class" : "-",
    };
  });

  return NextResponse.json(
    { records, classes: classesRes.data ?? [] },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin", "supervisor", "teacher"]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const studentId = String(body.student_id ?? "").trim();
  const term = String(body.term ?? "Term 1").trim().slice(0, 40) || "Term 1";
  const rating = String(body.rating ?? "Good").trim();
  const punctuality = String(body.punctuality ?? "Regular").trim().slice(0, 40);
  const recordDate =
    String(body.record_date ?? "").trim() || getTodayDateString();
  const behaviorNote =
    String(body.behavior_note ?? "").trim().slice(0, 600) || null;
  const strengths = String(body.strengths ?? "").trim().slice(0, 400) || null;

  if (!isValidUuid(studentId)) {
    return NextResponse.json({ error: "Student is required." }, { status: 400 });
  }
  if (!CONDUCT_RATINGS.includes(rating as (typeof CONDUCT_RATINGS)[number])) {
    return NextResponse.json({ error: "Invalid conduct rating." }, { status: 400 });
  }
  if (!isValidIsoDate(recordDate)) {
    return NextResponse.json({ error: "Invalid record date." }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    typeof body.academic_session_id === "string"
      ? body.academic_session_id
      : null
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }

  const [studentRes, enrollRes] = await Promise.all([
    auth.supabase
      .from("students")
      .select("id")
      .eq("id", studentId)
      .eq("school_id", schoolId)
      .maybeSingle(),
    auth.supabase
      .from("student_enrollments")
      .select("class_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionRes.session.id)
      .eq("student_id", studentId)
      .maybeSingle(),
  ]);

  if (!studentRes.data) {
    return NextResponse.json({ error: "Student not found." }, { status: 404 });
  }

  const { data: inserted, error } = await auth.supabase
    .from("conduct_records")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionRes.session.id,
      student_id: studentId,
      class_id: enrollRes.data?.class_id ?? null,
      record_date: recordDate,
      term,
      rating,
      punctuality,
      behavior_note: behaviorNote,
      strengths,
      recorded_by: auth.profile.id,
    })
    .select(
      "id, student_id, class_id, record_date, term, rating, punctuality, behavior_note, strengths, created_at"
    )
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to save conduct record: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ record: inserted }, { status: 201 });
}
