import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { validateExamCreate } from "@/lib/exams/validation";
import { fetchAllPaged } from "@/lib/supabase/pagination";
import type {
  ExamDirectoryItem,
  ExamRecord,
  ExamsListResponse,
} from "@/types/exams";

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  if (!sessionRes.session) {
    const empty: ExamsListResponse = {
      exams: [],
      activeSessionId: null,
      activeSessionName: null,
    };
    return NextResponse.json(empty, { status: 200 });
  }

  const sessionId = sessionRes.session.id;

  const [examsRes, schedulesRes, marksRes] = await Promise.all([
    auth.supabase
      .from("exams")
      .select(
        "id, school_id, academic_session_id, name, exam_type, start_date, end_date, status, passing_percentage, created_at, updated_at"
      )
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .order("start_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .returns<ExamRecord[]>(),
    fetchAllPaged<{ id: string; exam_id: string }>((from, to) =>
      auth.supabase
        .from("exam_schedules")
        .select("id, exam_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllPaged<{ exam_id: string; exam_schedule_id: string }>((from, to) =>
      auth.supabase
        .from("exam_marks")
        .select("exam_id, exam_schedule_id")
        .eq("school_id", schoolId)
        .eq("academic_session_id", sessionId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);

  if (examsRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch exams: ${examsRes.error.message}` },
      { status: 500 }
    );
  }

  const scheduleCountByExam = new Map<string, number>();
  for (const s of schedulesRes.data ?? []) {
    scheduleCountByExam.set(
      s.exam_id,
      (scheduleCountByExam.get(s.exam_id) ?? 0) + 1
    );
  }

  const marksPapersByExam = new Map<string, Set<string>>();
  for (const m of marksRes.data ?? []) {
    const set = marksPapersByExam.get(m.exam_id) ?? new Set<string>();
    set.add(m.exam_schedule_id);
    marksPapersByExam.set(m.exam_id, set);
  }

  const exams: ExamDirectoryItem[] = (examsRes.data ?? []).map((e) => ({
    ...e,
    scheduleCount: scheduleCountByExam.get(e.id) ?? 0,
    marksSubmittedPapersCount: marksPapersByExam.get(e.id)?.size ?? 0,
  }));

  const payload: ExamsListResponse = {
    exams,
    activeSessionId: sessionId,
    activeSessionName: sessionRes.session.name,
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
    },
  });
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

  const validation = validateExamCreate(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  if (input.status === "published") {
    return NextResponse.json(
      {
        error:
          "Cannot create a new exam directly as Published. Schedule papers and enter marks first.",
      },
      { status: 400 }
    );
  }
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    input.academic_session_id
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }

  const { data: inserted, error: insertErr } = await auth.supabase
    .from("exams")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionRes.session.id,
      name: input.name,
      exam_type: input.exam_type,
      start_date: input.start_date,
      end_date: input.end_date,
      status: input.status,
      passing_percentage: input.passing_percentage,
    })
    .select(
      "id, school_id, academic_session_id, name, exam_type, start_date, end_date, status, passing_percentage, created_at, updated_at"
    )
    .single<ExamRecord>();

  if (insertErr || !inserted) {
    return NextResponse.json(
      { error: `Failed to create exam: ${insertErr?.message ?? "Unknown error"}` },
      { status: insertErr?.code === "23505" ? 409 : 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  const { error: auditError } = await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "EXAM_CREATED",
    entity_type: "exam",
    details: {
      exam_id: inserted.id,
      academic_session_id: sessionRes.session.id,
      name: inserted.name,
      exam_type: inserted.exam_type,
      status: inserted.status,
    },
  });

  return NextResponse.json(
    {
      exam: inserted,
      ...(auditError ? { auditWarning: auditError.message } : {}),
    },
    { status: 201 }
  );
}
